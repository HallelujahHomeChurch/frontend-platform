// Deterministic canvas fixtures. Never open user files in this suite.
const primary = [
  {id:'normal'}, {id:'right', angle:90}, {id:'inverted', angle:180},
  {id:'left', angle:270}, {id:'tilted', angle:5}, {id:'high-crop', top:640},
  {id:'unreadable', invalid:true}
];
export const cases = [
  ...primary,
  ...[-12,-8,-5,-3,3,8,12].map(angle => ({id:'tilt'+angle, angle, top:680})),
  ...[2,3,4,5,6,7,8].map(exif => ({id:'exif'+exif, exif})),
  ...['glare','shadow','faint','blur','jpeg','small','margin','perspective','wrong-check','cut','empty'].flatMap(effect =>
    [0,90,180,270].map(angle => ({id:effect+angle, effect, angle, invalid:['wrong-check','cut','empty'].includes(effect)}))),
  ...['SOLO','CHEN<<YI<EN','VAN<DER<BERG<<ALEXANDER<ROBERT','LEE<<IGBO','NG<<KAI'].flatMap((name,i) =>
    [0,90].map(angle => ({id:'name'+i+'-'+angle, name, angle}))),
];
function checked(text) {
  const sum = [...text].reduce((total,c,i) => total + (c === '<' ? 0 : parseInt(c,36))*[7,3,1][i%3],0);
  return text + (sum % 10);
}

export async function fixture({id, angle=0, top=800, effect, name='DE<LA<CRUZ<<ANNA<MARIA', exif}) {
  const page = document.createElement('canvas');
  page.width = 1440;
  page.height = 920;
  const c = page.getContext('2d');
  c.fillStyle = '#f3f3f0';
  c.fillRect(0,0,page.width,page.height);
  c.fillStyle = '#d2dce0';
  c.fillRect(80,185,270,360);
  c.fillStyle = '#343434';
  c.font = 'bold 44px sans-serif';
  c.fillText('SYNTHETIC TEST — INVALID DOCUMENT',80,122);
  c.font = '32px sans-serif';
  const [family,given] = name.replaceAll('<',' ').split('  ');
  c.fillText('Surname: '+family,400,305);
  c.fillText('Given names: '+(given?.replaceAll(' ','-') ?? ''),400,375);
  c.fillStyle = effect === 'faint' ? '#cacaca' : '#222';
  c.font = '46px "OCR B", "Courier New", monospace';
  if(id !== 'unreadable' && effect !== 'empty') {
    const number = checked('ZST765432'), birth = checked('901122'), expiry = checked('321024'), optional = checked('<<<<<<<<<<<<<<');
    const digit = checked(number+birth+expiry+optional).slice(-1);
    c.fillText(('P<TWN'+name).padEnd(44,'<'),100,top);
    c.fillText(number+'TWN'+birth+'F'+expiry+optional+(effect === 'wrong-check' ? (Number(digit)+1)%10 : digit),100,top+56);
  }
  if(effect === 'cut') c.clearRect(1030,720,410,200);
  if(effect === 'glare' || effect === 'shadow') {
    const light = c.createLinearGradient(280,720,490,860);
    light.addColorStop(0,'transparent');
    light.addColorStop(.5,effect === 'glare' ? 'rgba(255,255,255,.72)' : 'rgba(0,0,0,.55)');
    light.addColorStop(1,'transparent');
    c.fillStyle=light;
    c.fillRect(0,0,page.width,page.height);
  }
  const rotated = document.createElement('canvas');
  const portrait = angle === 90 || angle === 270;
  const scale = effect === 'small' ? .65 : 1;
  const pad = effect === 'margin' ? 280 : 0;
  rotated.width = (portrait ? page.height : page.width)*scale+pad;
  rotated.height = (portrait ? page.width : page.height)*scale+pad;
  const out = rotated.getContext('2d');
  out.fillStyle = '#f3f3f0';
  out.fillRect(0,0,rotated.width,rotated.height);
  out.translate(rotated.width/2,rotated.height/2);
  out.rotate(angle * Math.PI/180);
  if(effect === 'blur') out.filter = 'blur(1.3px)';
  if(scale !== 1) out.scale(scale,scale);
  if(effect === 'perspective') {
    for(let y=0; y<page.height; y++) {
      const width=page.width-y*.18;
      out.drawImage(page,0,y,page.width,1,-width/2,y-page.height/2,width,1);
    }
  } else out.drawImage(page,-page.width/2,-page.height/2);
  const blob = await new Promise(resolve => rotated.toBlob(resolve,'image/jpeg',effect === 'jpeg' ? .4 : .94));
  // TIFF orientation tag in a tiny JPEG APP1 segment.
  const parts = exif ? [blob.slice(0,2),Uint8Array.of(255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,exif,0,0,0,0,0,0,0),blob.slice(2)] : [blob];
  return {file:new File(parts,id+'.jpg',{type:'image/jpeg'}), expected:{family,given,number:'ZST765432',expiry:'2032-10-24'}};
}
