import {useEffect,useRef,type CSSProperties} from 'react'
const PREFIX='<!--taro-rich-v1-->'
const tags=new Set(['P','DIV','BR','B','STRONG','I','EM','U','S','SPAN','UL','OL','LI','BLOCKQUOTE','FONT'])
const blocked=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','IMG','VIDEO','AUDIO','LINK','META','FORM','INPUT','BUTTON','TEXTAREA','SELECT','TEMPLATE'])
const colorOk=(value:string)=>/^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i.test(value)
function plainHtml(value:string){
 const root=document.createElement('div')
 for(const row of value.split(/\r?\n/)){
   const div=document.createElement('div')
   const parts=row.split(/(\*\*[^*]+\*\*)/g)
   for(const part of parts){if(part.startsWith('**')&&part.endsWith('**')&&part.length>4){const b=document.createElement('strong');b.textContent=part.slice(2,-2);div.append(b)}else div.append(document.createTextNode(part))}
   if(!div.textContent)div.append(document.createElement('br'))
   root.append(div)
 }
 return root.innerHTML
}
export function sanitizeDescription(html:string){
 const template=document.createElement('template');template.innerHTML=html.slice(0,50000)
 const result=document.createElement('div')
 function visit(node:Node,parent:HTMLElement,depth:number){
   if(depth>40)return
   if(node.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(node.textContent??''));return}
   if(node.nodeType!==Node.ELEMENT_NODE)return
   const element=node as HTMLElement,tag=element.tagName.toUpperCase()
   if(blocked.has(tag))return
   const target=tags.has(tag)?document.createElement(tag==='FONT'?'span':tag.toLowerCase()):parent
   if(target!==parent){
     const styles=element.style
     for(const key of ['color','backgroundColor'] as const){const v=styles[key]||(tag==='FONT'&&key==='color'?element.getAttribute('color')??'':'');if(colorOk(v))target.style[key]=v}
     if(['left','right','center','justify'].includes(styles.textAlign))target.style.textAlign=styles.textAlign
     if(['bold','normal','700'].includes(styles.fontWeight))target.style.fontWeight=styles.fontWeight
     if(styles.fontStyle==='italic')target.style.fontStyle='italic'
     if(styles.textDecoration==='underline')target.style.textDecoration='underline'
     if(/^\d+(?:\.\d+)?(?:px|pt|rem)$/.test(styles.fontSize)){const px=parseFloat(styles.fontSize)*(styles.fontSize.endsWith('pt')?4/3:styles.fontSize.endsWith('rem')?16:1);if(px>=10&&px<=32)target.style.fontSize=px+'px'}
     if(tag==='FONT'){const n=Number(element.getAttribute('size'));if(n>=1&&n<=6)target.style.fontSize=[10,12,14,18,22,28][n-1]+'px'}
     if(/^\d+(?:\.\d+)?px$/.test(styles.marginLeft))target.style.marginLeft=Math.min(64,parseFloat(styles.marginLeft))+'px'
     parent.append(target)
   }
   for(const child of Array.from(node.childNodes))visit(child,target,depth+1)
 }
 for(const child of Array.from(template.content.childNodes))visit(child,result,0)
 return result.innerHTML
}
export function descriptionHtml(value:string){
 return value.startsWith(PREFIX)?sanitizeDescription(value.slice(PREFIX.length)):plainHtml(value)
}
export function PublicDescription({value,style,className}:{value:string;style?:CSSProperties;className?:string}){
 return <div className={className} style={{whiteSpace:'normal',overflowWrap:'anywhere',textAlign:'left',lineHeight:1.55,...style}} dangerouslySetInnerHTML={{__html:descriptionHtml(value||'')}}/>
}
export default function RichDescriptionEditor({value,onChange}:{value:string;onChange:(v:string)=>void}){
 const editor=useRef<HTMLDivElement>(null),last=useRef(''),range=useRef<Range|null>(null)
 useEffect(()=>{if(editor.current&&last.current!==value){editor.current.innerHTML=descriptionHtml(value);last.current=value;range.current=null}},[value])
 const remember=()=>{const s=window.getSelection();if(s?.rangeCount&&editor.current?.contains(s.anchorNode))range.current=s.getRangeAt(0).cloneRange()}
 const emit=()=>{if(editor.current){last.current=PREFIX+sanitizeDescription(editor.current.innerHTML);onChange(last.current)}}
 const run=(command:string,arg?:string)=>{editor.current?.focus();const s=window.getSelection();if(range.current&&editor.current?.contains(range.current.commonAncestorContainer)){s?.removeAllRanges();s?.addRange(range.current)}document.execCommand(command,false,arg);remember();emit()}
 const buttons=[['bold','Negrito','B'],['italic','Itálico','I'],['underline','Sublinhar','U'],['justifyLeft','Alinhar à esquerda','←'],['justifyCenter','Centralizar','≡'],['justifyRight','Alinhar à direita','→'],['justifyFull','Justificar','☰'],['indent','Recuar','⇥'],['outdent','Diminuir recuo','⇤'],['insertUnorderedList','Marcadores','• Lista'],['insertOrderedList','Lista numerada','1. Lista'],['removeFormat','Limpar formatação','Limpar']]
 return <div className="stack" style={{gap:8}}>
   <div role="toolbar" aria-label="Formatação da descrição" style={{display:'flex',flexWrap:'wrap',gap:5,alignItems:'center'}}>
     {buttons.map(([cmd,label,caption])=><button key={cmd} type="button" className="btn ghost sm" title={label} aria-label={label} onMouseDown={e=>e.preventDefault()} onClick={()=>run(cmd)}>{caption}</button>)}
     <label style={{fontSize:12}}>Cor da fonte <input aria-label="Cor da fonte" type="color" defaultValue="#20202a" style={{width:34,height:26,padding:0}} onChange={e=>run('foreColor',e.target.value)}/></label>
     <label style={{fontSize:12}}>Destaque <input aria-label="Cor de destaque" type="color" defaultValue="#fff1a8" style={{width:34,height:26,padding:0}} onChange={e=>run('hiliteColor',e.target.value)}/></label>
     <label style={{fontSize:12}}>Tamanho <select aria-label="Tamanho da fonte" defaultValue="3" onChange={e=>run('fontSize',e.target.value)}>{[10,12,14,18,22,28].map((n,i)=><option key={n} value={i+1}>{n}px</option>)}</select></label>
   </div>
   <div ref={editor} contentEditable suppressContentEditableWarning role="textbox" aria-label="Descrição pública" aria-multiline="true" onMouseUp={remember} onKeyUp={remember} onBlur={remember} onInput={()=>{remember();emit()}} onPaste={e=>{e.preventDefault();document.execCommand('insertHTML',false,plainHtml(e.clipboardData.getData('text/plain')));remember();emit()}} style={{border:'1px solid #c9c4d0',borderRadius:6,padding:12,minHeight:160,maxHeight:460,overflow:'auto',lineHeight:1.55,background:'#fff',color:'#20202a'}}/>
   <small className="muted">Selecione o trecho para formatar. O texto antigo com **negrito** e quebras de linha também é reconhecido.</small>
 </div>
}
