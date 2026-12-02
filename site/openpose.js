// Procedural 3D landmark rig; no imported mesh or external assets.
export function createOpenPoseRig(T, scene) {
 const group=new T.Group();scene.add(group);const nodes={},rest=new Map(),pickables=[];
 const pickMaterial=new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false});
 const pickGeometry=new T.SphereGeometry(.065,12,8);
 function node(label,parent,x,y,z){const n=new T.Group();n.position.set(x,y,z);n.rotation.order='YXZ';parent.add(n);nodes[label]=n;rest.set(n,n.position.clone());const hit=new T.Mesh(pickGeometry,pickMaterial);hit.userData.joint=label;n.add(hit);pickables.push(hit);return n}
 const root=node('Pelvis / whole body',group,0,1.7,0),spine=node('Spine',root,0,.26,0),head=node('Neck / head',spine,0,.64,0);
 for(const [side,s]of [['Left',1],['Right',-1]]){const shoulder=node(side+' shoulder',spine,s*.34,.48,0),elbow=node(side+' elbow',shoulder,0,-.53,0);node(side+' wrist',elbow,0,-.46,0);const hip=node(side+' hip',root,s*.17,-.07,0),knee=node(side+' knee',hip,0,-.77,0);node(side+' ankle',knee,0,-.72,0)}
 const links=Object.entries(nodes).map(([label,bone])=>({label,bone,restWorld:new T.Quaternion()}));
 let proportions={},handPoses={Left:'relaxed',Right:'relaxed'};
 const local=(name,x=0,y=0,z=0)=>nodes[name].localToWorld(new T.Vector3(x,y,z));
 const faceLocal=(x,y,z)=>local('Neck / head',x*(proportions.head||100)/100,y*(proportions.head||100)/100,z*(proportions.head||100)/100);
 function pose(p,source,lift,autoGround){proportions=p;group.scale.setScalar(p.overall/100);group.position.set(0,lift,0);for(const[label,n]of Object.entries(nodes)){n.position.copy(rest.get(n));n.quaternion.copy(source[label].quaternion);if(label==='Spine')n.position.y*=p.torsoLength/100;else if(label==='Neck / head')n.position.y*=p.torsoLength/100;else if(label.endsWith('shoulder')){n.position.x*=p.shoulders/100;n.position.y*=p.torsoLength/100}else if(label.endsWith('elbow'))n.position.y*=p.upperArms/100;else if(label.endsWith('wrist'))n.position.y*=p.forearms/100;else if(label.endsWith('hip'))n.position.x*=p.hips/100;else if(label.endsWith('knee'))n.position.y*=p.thighs/100;else if(label.endsWith('ankle'))n.position.y*=p.shins/100}group.updateMatrixWorld(true);if(autoGround){const box=bounds();group.position.y+=.11+lift-box.min.y;group.updateMatrixWorld(true)}}
 function facePoints(state){const points=[];const eyes=state.eyes/100,brows=state.brows/100,smile=state.mouth/100,open=state.open/100;
 const put=(x,y,z)=>{const depth=z===undefined?.035+.115*Math.sqrt(Math.max(0,1-(x/.172)**2-((y-.25)/.265)**2)):z;points.push(faceLocal(x,y,depth))};
 // Standard 68-point ordering: jaw, brows, nose, eyes, outer and inner lips.
 for(let i=0;i<17;i++){const a=Math.PI*i/16;put(-.155*Math.cos(a),.255-.235*Math.sin(a),.012+.05*Math.sin(a))}
 for(const side of [-1,1])for(let i=0;i<5;i++){const t=i/4,x=side*.07+(t-.5)*.094;put(x,.351+.018*Math.sin(t*Math.PI)+side*brows*(t-.5)*.045)}
 for(let i=0;i<4;i++)put(0,.325-i*.029,.145+i*.018);
 for(let i=0;i<5;i++){const a=Math.PI*i/4;put(-.042*Math.cos(a),.215-.018*Math.sin(a),.152+.035*Math.sin(a))}
 for(const side of [-1,1]){const cx=side*.071,cy=.292,ey=.003+eyes*.018;for(const [x,y]of [[-1,0],[-.5,1],[.5,1],[1,0],[.5,-1],[-.5,-1]])put(cx+x*.041,cy+y*ey)}
 const cy=.126,rise=smile*.025,gap=open*.05;
 const outer=[[-1,0],[-.65,.6],[-.3,.8],[0,.55],[.3,.8],[.65,.6],[1,0],[.65,-.6],[.3,-.9],[0,-1],[ -.3,-.9],[-.65,-.6]];
 for(const [x,y]of outer)put(x*.065,cy+y*(.009+gap)+rise*x*x,.13);
 const inner=[[-1,0],[-.5,.65],[0,.5],[.5,.65],[1,0],[.5,-.65],[0,-.8],[-.5,-.65]];
 for(const [x,y]of inner)put(x*.052,cy+y*(.002+gap*.82)+rise*x*x,.133);
 return points;
 }
 function handPoints(side){const s=side==='Left'?1:-1,size=(proportions.hands||100)/100,name=side+' wrist',kind=handPoses[side],pts=[local(name)];
 const put=(x,y,z)=>pts.push(local(name,x*size,y*size,z*size));
 for(let finger=0;finger<5;finger++){const thumb=finger===0,baseX=thumb?-s*.044:s*(finger-2.5)*.029,baseY=thumb?-.045:-.135,length=thumb?.105:[0,.12,.135,.125,.10][finger];const curl=kind==='fist'?.95:kind==='point'&&finger!==1?.95:kind==='relaxed'?.32:0;
 let x=baseX,y=baseY,z=.015;for(let j=0;j<4;j++){const segment=j===0?0:length/3,angle=curl*(j/3)*2.2;y-=segment*Math.cos(angle);z+=segment*Math.sin(angle);if(thumb)x-=s*.022;else if(kind==='open')x+=s*(finger-2.5)*.006;put(x,y,z)}}return pts}
 function landmarks(state){const headScale=(proportions.head||100)/100,foot=(proportions.feet||100)/100;
 const body=[faceLocal(0,.235,.205),local('Neck / head'),local('Right shoulder'),local('Right elbow'),local('Right wrist'),local('Left shoulder'),local('Left elbow'),local('Left wrist'),local('Pelvis / whole body'),local('Right hip'),local('Right knee'),local('Right ankle'),local('Left hip'),local('Left knee'),local('Left ankle'),faceLocal(-.071,.292,.14),faceLocal(.071,.292,.14),faceLocal(-.16,.27,0),faceLocal(.16,.27,0),local('Left ankle',-.035*foot,-.06*foot,.23*foot),local('Left ankle',.065*foot,-.06*foot,.20*foot),local('Left ankle',0,-.06*foot,-.07*foot),local('Right ankle',.035*foot,-.06*foot,.23*foot),local('Right ankle',-.065*foot,-.06*foot,.20*foot),local('Right ankle',0,-.06*foot,-.07*foot)];
 return {body,face:facePoints(state),left:handPoints('Left'),right:handPoints('Right')};}
 function bounds(label){const box=new T.Box3();if(label==='Neck / head'){for(const x of [-.18,.18])for(const y of [0,.49])for(const z of [-.13,.21])box.expandByPoint(faceLocal(x,y,z));return box}if(label){const n=nodes[label];box.expandByPoint(n.getWorldPosition(new T.Vector3()));for(const c of n.children)if(c.isGroup)box.expandByPoint(c.getWorldPosition(new T.Vector3()));if(label.endsWith('wrist'))for(const p of handPoints(label.startsWith('Left')?'Left':'Right'))box.expandByPoint(p);if(box.getSize(new T.Vector3()).length()<.1)box.expandByScalar(.12*group.scale.x);return box}for(const n of Object.values(nodes))box.expandByPoint(n.getWorldPosition(new T.Vector3()));box.union(bounds('Neck / head'));for(const side of ['Left','Right']){for(const p of handPoints(side))box.expandByPoint(p);box.expandByPoint(local(side+' ankle',0,-.06*(proportions.feet||100)/100,.23*(proportions.feet||100)/100))}return box}
 const palette=['#ff0055','#ff0000','#ff5500','#ffaa00','#ffff00','#aaff00','#55ff00','#00ff00','#ff0000','#00ff55','#00ffaa','#00ffff','#00aaff','#0055ff','#0000ff','#ff00aa','#aa00ff','#ff00ff','#5500ff','#0000ff','#0000ff','#0000ff','#00ffff','#00ffff','#00ffff'];
 const pairs=[[1,8],[1,2],[1,5],[2,3],[3,4],[5,6],[6,7],[8,9],[9,10],[10,11],[8,12],[12,13],[13,14],[1,0],[0,15],[15,17],[0,16],[16,18],[14,19],[19,20],[14,21],[11,22],[22,23],[11,24]];
 function draw(ctx,camera,w,h,state,{guides=false,selected=null,ik=[],face=true,hands=true,stroke=1}={}){const data=landmarks(state),unit=Math.min(w,h)/720*stroke;ctx.clearRect(0,0,w,h);ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);ctx.lineCap='round';ctx.lineJoin='round';const cameraInverse=camera.matrixWorldInverse;
 const project=p=>{const q=p.clone().applyMatrix4(cameraInverse);if(q.z>=-camera.near)return null;const v=p.clone().project(camera);if(v.z>1)return null;return {x:(v.x+1)*w/2,y:(1-v.y)*h/2,depth:-q.z}};
 const line=(a,b,color,width)=>{if(!a||!b)return;ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()};
 const dot=(p,color,r)=>{if(!p)return;ctx.fillStyle=color;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill()};
 const body=data.body.map(project);const faceNormal=new T.Vector3(0,0,1).transformDirection(head.matrixWorld),view=camera.position.clone().sub(faceLocal(0,.25,0)).normalize(),front=faceNormal.dot(view)>0.05;
 if(!front)for(const i of [0,15,16])body[i]=null;
 pairs.map(([a,b],i)=>({a,b,i,d:(body[a]?.depth||0)+(body[b]?.depth||0)})).sort((a,b)=>b.d-a.d).forEach(({a,b,i})=>line(body[a],body[b],palette[i%palette.length],5*unit));body.forEach((p,i)=>dot(p,palette[i],4*unit));
 if(hands)for(const points of [data.left,data.right]){const ps=points.map(project);for(let f=0;f<5;f++){const color=['#ff0000','#ffff00','#00ff00','#00ffff','#ff00ff'][f];let prev=0;for(let j=0;j<4;j++){const next=1+f*4+j;line(ps[prev],ps[next],color,1.6*unit);dot(ps[next],color,2*unit);prev=next}}dot(ps[0],'#fff',2*unit)}
 if(face&&front){const ps=data.face.map(project);for(const [start,end,closed]of [[0,16,false],[17,21,false],[22,26,false],[27,30,false],[31,35,false],[36,41,true],[42,47,true],[48,59,true],[60,67,true]]){for(let i=start;i<end;i++)line(ps[i],ps[i+1],'#fff',.8*unit);if(closed)line(ps[end],ps[start],'#fff',.8*unit)}ps.forEach(p=>dot(p,'#fff',1.5*unit))}
 if(guides){if(selected&&nodes[selected]){const p=project(nodes[selected].getWorldPosition(new T.Vector3()));if(p){ctx.strokeStyle='#fff';ctx.lineWidth=1.5*unit;ctx.beginPath();ctx.arc(p.x,p.y,10*unit,0,Math.PI*2);ctx.stroke()}}for(const entry of ik){const p=project(new T.Vector3().fromArray(entry.position));if(p){ctx.strokeStyle=entry.selected?'#fff':'#aaa';ctx.lineWidth=2*unit;ctx.strokeRect(p.x-8*unit,p.y-8*unit,16*unit,16*unit)}}}
 }
 return {group,nodes,links,pickables,pose,bounds,draw,landmarks,handPoses,dispose(){group.removeFromParent();pickGeometry.dispose();pickMaterial.dispose()}};
}
