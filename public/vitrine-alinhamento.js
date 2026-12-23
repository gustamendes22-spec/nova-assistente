// Geometria em pixels da foto, antes de qualquer ajuste de escala para o anúncio.
const VitrineAlinhamento = (() => {
  const rad = Math.PI / 180;
  function bounds(points) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const left = Math.min(...xs), top = Math.min(...ys);
    const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
    return {left, top, width, height, cx:left + width/2, cy:top + height/2};
  }

  // Procura trechos retos e extensos na parte superior e inferior da silhueta.
  // Junta segmentos colineares para aceitar também recortes com muitos vértices.
  function edges(points, box) {
    const tolerance = Math.max(1, Math.min(box.width, box.height) * 0.009);
    const found = {};
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      for (let j = 1; j < points.length; j++) {
        const b = points[(i+j) % points.length];
        const dx = b[0]-a[0], dy = b[1]-a[1];
        if (Math.abs(dx) < box.width * 0.35 || Math.abs(dy) > Math.abs(dx) * 0.7) continue;
        const slope = dy/dx;
        const distance = p => p[1]-a[1] - slope*(p[0]-a[0]);
        const middle = distance([box.cx,box.cy]);
        if (Math.abs(middle) < box.height * 0.22) continue;
        const side = middle > 0 ? 'top' : 'bottom';
        let deviation = 0;
        for (let k = 1; k < j && deviation <= tolerance; k++) {
          deviation = Math.max(deviation,Math.abs(distance(points[(i+k) % points.length])));
        }
        if (deviation > tolerance) continue;
        const score = Math.abs(dx) - 10*deviation;
        if (found[side]?.score >= score) continue;
        if (points.some(p => Math.sign(middle)*distance(p) < -2*tolerance)) continue;
        found[side] = {a,b,score,angle:Math.atan(slope)};
      }
    }
    return found;
  }

  function automatic(points) {
    const box = bounds(points);
    const {top,bottom} = edges(points,box);
    const neutral = {angle:0, perspective:0, shear:0, detected:false};
    // Evita corrigir vistas laterais e contornos ambíguos.
    if (!top || !bottom || Math.abs(top.angle-bottom.angle) > 9*rad) return neutral;
    const angle = -(top.angle+bottom.angle)/2;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    function rotate([x,y]) {
      return [(x-box.cx)*cos - (y-box.cy)*sin, (x-box.cx)*sin + (y-box.cy)*cos];
    }
    function line(edge) {
      const [x,y] = rotate(edge.a), [u,v] = rotate(edge.b);
      const slope = (v-y)/(u-x);
      return {slope, intercept:y-slope*x, x,u};
    }
    const upper = line(top), lower = line(bottom);
    const height = lower.intercept-upper.intercept;
    if (height < box.height * 0.4) return neutral;

    // A divisão por 1 + k*x torna as duas bordas paralelas.
    const k = (lower.slope-upper.slope)/height;
    const span = Math.max(...points.map(p => Math.abs(rotate(p)[0])));
    const perspective = Math.abs(k*span) <= 0.12 && Math.abs(k*span) > 0.002 ? k : 0;
    const projectX = x => x/(1+perspective*x);
    const center = edge => (projectX(edge.x)+projectX(edge.u))/2;
    const skew = (center(lower)-center(upper))/height;
    const shear = Math.abs(skew) <= 0.14 ? skew : 0;
    const offset = (upper.intercept+lower.intercept)/2;
    return {angle,perspective,shear,offset,detected:true};
  }

  function plan(points, enabled=true) {
    const box = bounds(points);
    const correction = enabled ? automatic(points) : {angle:0, perspective:0, shear:0};
    const {angle, perspective, shear, offset=0} = correction;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    function project([x,y]) {
      const u = (x-box.cx)*cos - (y-box.cy)*sin;
      const v = (x-box.cx)*sin + (y-box.cy)*cos - offset;
      const divisor = 1+perspective*u;
      return [(u-shear*v)/divisor, v/divisor];
    }
    const mapped = points.map(project);
    // Com bordas paralelas, o canvas aplica a matriz diretamente à foto.
    const [tx,ty] = project([0,0]);
    const matrix = [cos-shear*sin, sin, -sin-shear*cos, cos, tx, ty];
    return {project,mapped,matrix,box,cos,sin,perspective,shear,offset,detected:!!correction.detected};
  }

  function fit(mapped,width,height,degrees,fill=0.78) {
    const angle = degrees*rad;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const box = bounds(mapped.map(([x,y]) => [x*cos-y*sin, x*sin+y*cos]));
    const scale = Math.min(width*0.86/Math.max(1,box.width),height*fill/Math.max(1,box.height));
    return {angle,scale,box};
  }
  // A largura acompanha o tamanho do produto, mesmo com margens grandes na foto.
  function edgeWidth(points, strength) {
    const {width,height}=bounds(points);
    const shortSide=Math.min(width,height);
    const normal=Math.min(shortSide*0.01, Math.max(1.25,shortSide*0.004));
    return normal*Math.max(0,Math.min(strength,100))/40;
  }
  // Cantos internos, em ordem horária a partir do superior esquerdo.
  function validScreen(quad, outline=[]) {
    if (!Array.isArray(quad) || quad.length!==4 ||
        !quad.every(p=>Array.isArray(p) && p.length===2 && p.every(n=>Number.isFinite(n) && n>=0 && n<=1000))) return false;
    const [a,b,c,d]=quad;
    if(a[0]>=b[0] || d[0]>=c[0] || a[1]>=d[1] || b[1]>=c[1])return false;
    if (!quad.every(([x,y],i)=>{
      const [u,v]=quad[(i+1)%4], [r,s]=quad[(i+2)%4];
      return (u-x)*(s-y)-(v-y)*(r-x)>1000;
    })) return false;
    if(!outline.length)return true;
    // Descarta coordenadas externas ao equipamento, inclusive em recortes côncavos.
    return quad.every(([x,y])=>{
      let inside=false;
      outline.forEach(([a,b],i)=>{
        const [c,d]=outline[(i+1)%outline.length];
        if((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
      });
      return inside;
    });
  }
  return {plan,fit,bounds,edgeWidth,validScreen};
})();
if (typeof module !== 'undefined') module.exports = VitrineAlinhamento;
