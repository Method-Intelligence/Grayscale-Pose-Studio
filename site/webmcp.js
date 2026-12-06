// Pose Studio operating tools. No Midom authoring, network, generation, or spending APIs.
// Current WebMCP: document.modelContext; legacy Chromium/agent hosts: navigator.modelContext.
export async function registerPoseStudioTools(app) {
 const context = document.modelContext || navigator.modelContext;
 if (!context?.registerTool) { app.status('WebMCP is not supported by this browser. Manual controls remain available.'); return; }
 const lifetime = new AbortController();
 let busy=false, history=[];
 const clone=value=>JSON.parse(JSON.stringify(value));
 const object=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false});
 const enums=values=>({type:'string',enum:values});
 const allControls=()=>Array.from(document.querySelectorAll('aside input[id], aside select[id]')).filter(el=>['range','number','checkbox','color','select-one'].includes(el.type));
 const valueOf=el=>el.type==='checkbox'?el.checked:['range','number'].includes(el.type)?Number(el.value):el.value;
 const controlInfo=el=>({id:el.id,label:el.getAttribute('aria-label')||el.labels?.[0]?.textContent.trim()||el.id,type:el.type,value:valueOf(el),disabled:el.disabled,...(['range','number'].includes(el.type)?{min:el.min===''?null:Number(el.min),max:el.max===''?null:Number(el.max),step:el.step}:{}),...(el.tagName==='SELECT'?{options:Array.from(el.options,o=>({value:o.value,label:o.textContent}))}:{})});
 const actions=()=>Array.from(document.querySelectorAll('aside [data-pose], aside [data-build], aside [data-view], aside [data-pan]')).map(el=>({id:['pose','build','view','pan'].map(k=>el.dataset[k]?'preset:'+k+':'+el.dataset[k]:null).find(Boolean),label:el.textContent.trim(),el})).concat(['mirror','reset-joint','fit-figure','frame-face','frame-selected','frame-all','reset-view','light-reset','light-day','light-night','ik-reset','ik-release','clean'].map(id=>({id,label:document.getElementById(id)?.textContent.trim(),el:document.getElementById(id)}))).filter(a=>a.el);
 const read=()=>({purpose:'Create control images and pose data only; no AI image generation.',state:app.snapshot(),controls:allControls().map(controlInfo),actions:actions().map(({id,label,el})=>({id,label,disabled:el.disabled})),undoDepth:history.length,undoLimit:20});
 function validate(input,schema,path='input') {
  if(schema.type==='object'){if(!input||typeof input!=='object'||Array.isArray(input))throw Error(path+' must be an object');for(const k of schema.required||[])if(!(k in input))throw Error(path+'.'+k+' is required');for(const k of Object.keys(input)){if(!Object.hasOwn(schema.properties,k))throw Error('Unknown '+path+'.'+k);validate(input[k],schema.properties[k],path+'.'+k)}}
  else if(schema.type==='array'){if(!Array.isArray(input)||input.length<(schema.minItems||0)||input.length>(schema.maxItems||Infinity))throw Error('Invalid array at '+path);input.forEach((v,i)=>validate(v,schema.items,path+'['+i+']'))}
  else if(schema.type==='string'){if(typeof input!=='string'||(schema.maxLength&&input.length>schema.maxLength))throw Error('Invalid string at '+path)}
  else if(schema.type==='number'){if(typeof input!=='number'||!Number.isFinite(input)||input<schema.minimum||input>schema.maximum)throw Error('Invalid number at '+path)}
  else if(schema.type==='boolean'&&typeof input!=='boolean')throw Error('Invalid boolean at '+path);
  if(schema.enum&&!schema.enum.includes(input))throw Error('Unsupported value at '+path);
  if(schema.anyOf&&!schema.anyOf.some(s=>{try{validate(input,s,path);return true}catch{return false}}))throw Error('Invalid value at '+path);
 }
 const remember=before=>{history.push(before);if(history.length>20)history.shift()};
 function changed(message){app.status('Agent: '+message);return {ok:true,...read()}}
 async function run(input,schema,options,write,fn){
  if(busy)return {error:'Another Pose Studio tool is running.'};
  busy=true;let before;
  try{validate(input,schema);if(options?.signal?.aborted)throw Error('Tool cancelled');if(write){before=clone(app.snapshot());app.show()}
   const result=await fn(input);if(write){remember(before);if(result&&typeof result==='object'&&Object.hasOwn(result,'undoDepth'))result.undoDepth=history.length}return result;
  }catch(error){if(before){try{app.restore(before)}catch(restoreError){return {error:error.message,restoreError:restoreError.message}}}return {error:error.message}}
  finally{busy=false}
 }
 const definitions=[];
 function tool(name,description,schema,write,fn){definitions.push({name:'pose_studio_'+name,description,inputSchema:schema,annotations:{readOnlyHint:!write,consequentialHint:false},execute:(input={},options={})=>run(input,schema,options,write,fn)})}
 tool('get_state','Read the pose, camera, lighting and available controls with their limits. Read this before changing the studio. This app prepares control images; it does not generate AI images.',object(),false,()=>read());
 const controlIds=allControls().map(el=>el.id);
 const settingsSchema=object({settings:{type:'array',minItems:1,maxItems:100,items:object({id:enums(controlIds),value:{anyOf:[{type:'number'},{type:'string',maxLength:100},{type:'boolean'}]}},['id','value'])}},['settings']);
 tool('set_controls','Change studio controls in order using IDs and limits from get_state. Set figure-mode before mode-specific controls. Uses the same handlers as the visible UI; any error rolls the batch back. Joint angles use degrees. Numeric camera world coordinates use scene units.',settingsSchema,true,({settings})=>{
  for(const setting of settings){const el=allControls().find(el=>el.id===setting.id);if(!el||el.disabled)throw Error('Control unavailable in this figure mode: '+setting.id);
   const v=setting.value;if(el.type==='checkbox'){if(typeof v!=='boolean')throw Error('Expected boolean: '+el.id);el.checked=v}
   else if(['range','number'].includes(el.type)){if(typeof v!=='number'||!Number.isFinite(v)||(el.min!==''&&v<Number(el.min))||(el.max!==''&&v>Number(el.max)))throw Error('Value outside numeric limits: '+el.id);el.value=String(v)}
   else if(el.tagName==='SELECT'){if(typeof v!=='string'||!Array.from(el.options).some(o=>o.value===v&&!o.disabled))throw Error('Invalid option: '+el.id);el.value=v}
   else if(el.type==='color'){if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))throw Error('Expected #RRGGBB: '+el.id);el.value=v}
   const event=el.oninput?'input':'change';el.dispatchEvent(new Event(event,{bubbles:true}));
  }return changed('Updated '+settings.length+' control(s).');
 });
 tool('action','Apply a starting pose, body build, view, framing, mirror, IK reset/release, lighting preset, or clean-view action. IDs are listed by get_state. These actions affect the visible local studio and can be undone.',object({action:enums(actions().map(a=>a.id))},['action']),true,({action})=>{const a=actions().find(a=>a.id===action);if(!a||a.el.disabled)throw Error('Action unavailable in this figure mode');a.el.click();return changed(a.label)});
 tool('capture','Capture the current mannequin or OpenPose composition as a PNG control/reference image. Displays the same capture as the manual button and returns PNG content and dimensions. No upload, AI generation, file write, or clipboard change.',object(),false,()=>{app.show();app.capture();const output=document.getElementById('reference'),url=output.toDataURL('image/png');return {content:[{type:'text',text:JSON.stringify({width:output.width,height:output.height,mimeType:'image/png',figureMode:app.snapshot().figureMode,purpose:'Control image / pose reference'})},{type:'image',mimeType:'image/png',data:url.slice(url.indexOf(',')+1)}]}});
 tool('export_pose','Return reusable grayscale-pose-v1 pose data, including camera, lighting, proportions, IK, expressions and capture options. No download, clipboard, or external transfer is performed by the page.',object(),false,()=>({pose:app.snapshot()}));
 tool('export_openpose','Export projected BODY_25, face and hand keypoints in the selected output pixel coordinates. Select OpenPose mode first. This is pose data, not an AI-generated image.',object(),false,()=>{if(app.snapshot().figureMode!=='openpose')throw Error('Select OpenPose mode first');return {openpose:app.exportOpenPose()}});
 tool('undo','Undo the most recent successful agent control/action batch. Restores its preceding state, including camera and lighting. Manual edits made after that batch are replaced by the restored state.',object(),false,()=>{if(!history.length)throw Error('No agent changes to undo');const previous=history[history.length-1];app.show();app.restore(previous);history.pop();return changed('Undid the last agent edit.')});
 // Undo mutates state, but must not itself create an undo entry.
 definitions.find(d=>d.name==='pose_studio_undo').annotations.readOnlyHint=false;
 tool('reset','Reset pose, proportions, camera, lighting and figure settings to the initial studio state. The reset can be undone.',object(),true,()=>{app.restore(app.initial);return changed('Reset the studio.')});
 const register=async()=>{const added=[];try{for(const definition of definitions){await context.registerTool(definition,{signal:lifetime.signal});added.push(definition.name)}app.status('WebMCP ready · '+definitions.length+' Pose Studio tools available.')}catch(error){lifetime.abort();if(context.unregisterTool)for(const name of added)try{context.unregisterTool(name)}catch{}app.status('WebMCP registration unavailable: '+error.message);console.warn('Pose Studio WebMCP:',error)}};
 const pending=register();context.waitForToolsUntil?.(pending);await pending;
 window.addEventListener('pagehide',()=>{lifetime.abort();if(context.unregisterTool)for(const definition of definitions)try{context.unregisterTool(definition.name)}catch{}},{once:true});
}
