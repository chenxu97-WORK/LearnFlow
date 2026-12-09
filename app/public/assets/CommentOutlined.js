import{r as c,a as E,j as h,R as T}from"./react-vendor.js";import{M as z}from"./index.js";import{aK as L,aL as M,aM as q,aN as A,c as D,aO as _}from"./antd.js";const U="modulepreload",B=function(e){return"/assets/"+e},S={},ne=function(t,n,o){let r=Promise.resolve();if(n&&n.length>0){let f=function(i){return Promise.all(i.map(a=>Promise.resolve(a).then(m=>({status:"fulfilled",value:m}),m=>({status:"rejected",reason:m}))))};document.getElementsByTagName("link");const d=document.querySelector("meta[property=csp-nonce]"),l=d?.nonce||d?.getAttribute("nonce");r=f(n.map(i=>{if(i=B(i),i in S)return;S[i]=!0;const a=i.endsWith(".css"),m=a?'[rel="stylesheet"]':"";if(document.querySelector(`link[href="${i}"]${m}`))return;const u=document.createElement("link");if(u.rel=a?"stylesheet":U,a||(u.as="script"),u.crossOrigin="",u.href=i,l&&u.setAttribute("nonce",l),document.head.appendChild(u),a)return new Promise((p,C)=>{u.addEventListener("load",p),u.addEventListener("error",()=>C(new Error(`Unable to preload CSS for ${i}`)))})}))}function s(d){const l=new Event("vite:preloadError",{cancelable:!0});if(l.payload=d,window.dispatchEvent(l),!l.defaultPrevented)throw d}return r.then(d=>{for(const l of d||[])l.status==="rejected"&&s(l.reason);return t().catch(s)})},K=c.createRef();function oe(){const[e,t]=c.useState(null),n=()=>{E.flushSync(()=>t(null)),document.querySelector("#dialog")?.dispatchEvent(new Event("close"))},o=()=>{document.querySelector("#dialog").dispatchEvent(new Event("cancel",{cancelable:!0}))&&n()};return c.useEffect(()=>{if(e===null)return;const r=s=>{s.key!=="Escape"||s.defaultPrevented||document.querySelector('#dialog [role="combobox"][aria-expanded="true"]')||(s.preventDefault(),o())};return document.addEventListener("keydown",r),()=>document.removeEventListener("keydown",r)},[e]),c.useImperativeHandle(K,()=>({open:e!==null,show:r=>E.flushSync(()=>t(r)),close:n}),[e]),h.jsx(z,{open:e!==null,title:h.jsx("h2",{className:"training-modal-title",children:e}),footer:null,centered:!0,forceRender:!0,className:"training-modal",width:"min(var(--training-modal-width, 900px), calc(100vw - 2rem))",mask:{closable:!1},keyboard:!1,closable:{"aria-label":"关闭弹窗"},closeIcon:h.jsx("span",{id:"close-dialog","aria-label":"关闭弹窗",children:"×"}),onCancel:o,styles:{header:{margin:0},body:{minWidth:0}},children:h.jsx("div",{id:"dialog",className:"learning-dialog",hidden:e===null,children:h.jsx("div",{id:"dialog-body"})})})}const R=c.createContext({});function W(e){return e.replace(/-(.)/g,(t,n)=>n.toUpperCase())}function H(e,t){A(e,`[@ant-design/icons] ${t}`)}function $(e){return typeof e=="object"&&typeof e.name=="string"&&typeof e.theme=="string"&&(typeof e.icon=="object"||typeof e.icon=="function")}function j(e={}){return Object.keys(e).reduce((t,n)=>{const o=e[n];switch(n){case"class":t.className=o,delete t.class;break;default:delete t[n],t[W(n)]=o}return t},{})}function b(e,t,n){return n?T.createElement(e.tag,{key:t,...j(e.attrs),...n},(e.children||[]).map((o,r)=>b(o,`${t}-${e.tag}-${r}`))):T.createElement(e.tag,{key:t,...j(e.attrs)},(e.children||[]).map((o,r)=>b(o,`${t}-${e.tag}-${r}`)))}function O(e){return L(e)[0]}function I(e){return e?Array.isArray(e)?e:[e]:[]}const V=`
.anticon {
  display: inline-flex;
  align-items: center;
  color: inherit;
  font-style: normal;
  line-height: 0;
  text-align: center;
  text-transform: none;
  vertical-align: -0.125em;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

.anticon > * {
  line-height: 1;
}

.anticon svg {
  display: inline-block;
  vertical-align: inherit;
}

.anticon::before {
  display: none;
}

.anticon .anticon-icon {
  display: block;
}

.anticon[tabindex] {
  cursor: pointer;
}

.anticon-spin {
  -webkit-animation: loadingCircle 1s infinite linear;
  animation: loadingCircle 1s infinite linear;
}

@-webkit-keyframes loadingCircle {
  100% {
    -webkit-transform: rotate(360deg);
    transform: rotate(360deg);
  }
}

@keyframes loadingCircle {
  100% {
    -webkit-transform: rotate(360deg);
    transform: rotate(360deg);
  }
}
`,F=e=>{const{csp:t,prefixCls:n,layer:o}=c.useContext(R);let r=V;n&&(r=r.replace(/anticon/g,n)),o&&(r=`@layer ${o} {
${r}
}`),c.useEffect(()=>{const s=e.current,d=M(s);q(r,"@ant-design-icons",{prepend:!o,csp:t,attachTo:d})},[])},y={primaryColor:"#333",secondaryColor:"#E6E6E6",calculated:!1};function G({primaryColor:e,secondaryColor:t}){y.primaryColor=e,y.secondaryColor=t||O(e),y.calculated=!!t}function J(){return{...y}}const g=e=>{const{icon:t,className:n,onClick:o,style:r,primaryColor:s,secondaryColor:d,...l}=e,f=c.useRef(null);let i=y;if(s&&(i={primaryColor:s,secondaryColor:d||O(s)}),F(f),H($(t),`icon should be icon definiton, but got ${t}`),!$(t))return null;let a=t;return a&&typeof a.icon=="function"&&(a={...a,icon:a.icon(i.primaryColor,i.secondaryColor)}),b(a.icon,`svg-${a.name}`,{className:n,onClick:o,style:r,"data-icon":a.name,width:"1em",height:"1em",fill:"currentColor","aria-hidden":"true",...l,ref:f})};g.displayName="IconReact";g.getTwoToneColors=J;g.setTwoToneColors=G;function N(e){const[t,n]=I(e);return g.setTwoToneColors({primaryColor:t,secondaryColor:n})}function Q(){const e=g.getTwoToneColors();return e.calculated?[e.primaryColor,e.secondaryColor]:e.primaryColor}function v(){return v=Object.assign?Object.assign.bind():function(e){for(var t=1;t<arguments.length;t++){var n=arguments[t];for(var o in n)Object.prototype.hasOwnProperty.call(n,o)&&(e[o]=n[o])}return e},v.apply(this,arguments)}N(_.primary);const x=c.forwardRef((e,t)=>{const{className:n,icon:o,spin:r,rotate:s,tabIndex:d,onClick:l,twoToneColor:f,...i}=e,{prefixCls:a="anticon",rootClassName:m}=c.useContext(R),u=D(m,a,{[`${a}-${o.name}`]:!!o.name,[`${a}-spin`]:!!r||o.name==="loading"},n);let p=d;p===void 0&&l&&(p=-1);const C=s?{msTransform:`rotate(${s}deg)`,transform:`rotate(${s}deg)`}:void 0,[k,P]=I(f);return c.createElement("span",v({role:"img","aria-label":o.name},i,{ref:t,tabIndex:p,onClick:l,className:u}),c.createElement(g,{icon:o,primaryColor:k,secondaryColor:P,style:C}))});x.getTwoToneColor=Q;x.setTwoToneColor=N;var X={icon:{tag:"svg",attrs:{viewBox:"64 64 896 896",focusable:"false"},children:[{tag:"path",attrs:{d:"M573 421c-23.1 0-41 17.9-41 40s17.9 40 41 40c21.1 0 39-17.9 39-40s-17.9-40-39-40zm-280 0c-23.1 0-41 17.9-41 40s17.9 40 41 40c21.1 0 39-17.9 39-40s-17.9-40-39-40z"}},{tag:"path",attrs:{d:"M894 345a343.92 343.92 0 00-189-130v.1c-17.1-19-36.4-36.5-58-52.1-163.7-119-393.5-82.7-513 81-96.3 133-92.2 311.9 6 439l.8 132.6c0 3.2.5 6.4 1.5 9.4a31.95 31.95 0 0040.1 20.9L309 806c33.5 11.9 68.1 18.7 102.5 20.6l-.5.4c89.1 64.9 205.9 84.4 313 49l127.1 41.4c3.2 1 6.5 1.6 9.9 1.6 17.7 0 32-14.3 32-32V753c88.1-119.6 90.4-284.9 1-408zM323 735l-12-5-99 31-1-104-8-9c-84.6-103.2-90.2-251.9-11-361 96.4-132.2 281.2-161.4 413-66 132.2 96.1 161.5 280.6 66 412-80.1 109.9-223.5 150.5-348 102zm505-17l-8 10 1 104-98-33-12 5c-56 20.8-115.7 22.5-171 7l-.2-.1A367.31 367.31 0 00729 676c76.4-105.3 88.8-237.6 44.4-350.4l.6.4c23 16.5 44.1 37.1 62 62 72.6 99.6 68.5 235.2-8 330z"}},{tag:"path",attrs:{d:"M433 421c-23.1 0-41 17.9-41 40s17.9 40 41 40c21.1 0 39-17.9 39-40s-17.9-40-39-40z"}}]},name:"comment",theme:"outlined"};function w(){return w=Object.assign?Object.assign.bind():function(e){for(var t=1;t<arguments.length;t++){var n=arguments[t];for(var o in n)Object.prototype.hasOwnProperty.call(n,o)&&(e[o]=n[o])}return e},w.apply(this,arguments)}const Y=(e,t)=>c.createElement(x,w({},e,{ref:t,icon:X})),re=c.forwardRef(Y);export{x as I,re as R,oe as T,ne as _,K as t};
