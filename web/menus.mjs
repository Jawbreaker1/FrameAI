// Native Qt popup geometry is outside the dashboard's control.
// Keep each select as the source of options and values, but draw the entire
// open list in the same web view, with one disposable listbox at a time.
const controls=new WeakMap();
let current,serial=0;

export function setChoice(select,value){
  select.value=value;
  controls.get(select)?.refresh();
}

export function menuBounds(anchor,width,height,viewportWidth,viewportHeight){
  const gap=6,edge=8;
  const above=anchor.top-gap-edge,below=viewportHeight-anchor.bottom-gap-edge;
  const up=height>below&&above>below;
  const maxHeight=Math.max(0,Math.floor(up?above:below));
  const top=up?anchor.top-gap-Math.min(maxHeight,height):anchor.bottom+gap;
  return {top,left:Math.max(edge,Math.min(anchor.left,viewportWidth-width-edge)),maxHeight};
}

export function installMenus(root){
  if(current&&!current.select.isConnected)current.close();
  for(const select of root.querySelectorAll('select')){
    if(controls.has(select)||select.multiple||select.size>1)continue;
    const field=document.createElement('span'),button=document.createElement('button');
    const label=select.labels[0];
    field.className='choice';
    button.type='button';
    button.id='choice-'+(select.id||++serial);
    button.setAttribute('role','combobox');
    button.setAttribute('aria-haspopup','listbox');
    button.setAttribute('aria-expanded','false');
    select.before(field);
    field.append(button,select);
    select.inert=true;
    if(label)label.htmlFor=button.id;

    function refresh(){
      button.textContent=select.selectedOptions[0]?.label||'';
      button.disabled=select.disabled;
      button.title=select.title;
      if(current?.select===select)current.close();
    }
    const observer=new MutationObserver(refresh);
    observer.observe(select,{attributes:true,attributeFilter:['disabled','title','label'],childList:true,subtree:true,characterData:true});
    controls.set(select,{refresh});
    select.addEventListener('change',refresh);
    refresh();
    button.addEventListener('click',()=>{
      if(current?.select===select)current.close();
      else open(select,button);
    });
    button.addEventListener('keydown',event=>{
      if(event.ctrlKey||event.metaKey||event.isComposing)return;
      const key=event.key,active=current?.select===select;
      if(active&&(key==='Tab'||key==='Escape')){
        if(key==='Escape')event.preventDefault();
        current.close();
        return;
      }
      if(!['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(key)&&key.length!==1)return;
      event.preventDefault();
      if(!active)open(select,button);
      if(!active&&['Enter',' ','ArrowDown','ArrowUp'].includes(key))return;
      current?.key(key);
    });
  }
}

function open(select,button){
  current?.close();
  if(select.matches(':disabled')||!button.isConnected)return;
  const list=document.createElement('div'),rows=[];
  list.className='choice-list';
  list.id=button.id+'-list';
  list.setAttribute('role','listbox');
  list.setAttribute('aria-labelledby',button.id);
  if(list.showPopover)list.popover='manual';
  const scope=new AbortController();
  const listen=(target,type,fn)=>target.addEventListener(type,fn,{capture:true,signal:scope.signal});
  let index=0,search='',typedAt=0;
  function close(){
    scope.abort();
    list.remove();
    button.removeAttribute('aria-controls');
    button.removeAttribute('aria-activedescendant');
    button.setAttribute('aria-expanded','false');
    current=null;
  }
  function commit(row){
    const option=row.option;
    close();
    if(select.matches(':disabled')||option.disabled||!select.contains(option)||option.selected)return;
    select.selectedIndex=option.index;
    select.dispatchEvent(new Event('input',{bubbles:true}));
    select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  for(const option of select.options){
    if(option.hidden)continue;
    const item=document.createElement('div');
    item.id=list.id+'-'+option.index;
    item.setAttribute('role','option');
    item.setAttribute('aria-selected',String(option.selected));
    item.textContent=option.label;
    list.append(item);
    if(option.disabled){item.setAttribute('aria-disabled','true');continue}
    const row={item,option};
    if(option.selected)index=rows.length;
    rows.push(row);
    item.onclick=()=>commit(row);
  }
  if(!rows.length)return;
  button.focus({preventScroll:true});
  button.setAttribute('aria-expanded','true');
  button.setAttribute('aria-controls',list.id);
  const a=button.getBoundingClientRect();
  const w=document.documentElement.clientWidth,h=document.documentElement.clientHeight;
  list.style.minWidth=Math.min(a.width,w-16)+'px';
  document.body.append(list);
  list.showPopover?.();
  const size=list.getBoundingClientRect();
  const rect=menuBounds(a,size.width,size.height,w,h);
  list.style.maxHeight=rect.maxHeight+'px';
  list.style.top=rect.top+'px';
  list.style.left=rect.left+'px';

  function highlight(next){
    rows[index].item.classList.remove('active');
    index=(next+rows.length)%rows.length;
    const {item}=rows[index];
    item.classList.add('active');
    button.setAttribute('aria-activedescendant',item.id);
    const top=item.offsetTop,bottom=top+item.offsetHeight;
    if(top<list.scrollTop)list.scrollTop=top;
    else if(bottom>list.scrollTop+list.clientHeight)list.scrollTop=bottom-list.clientHeight;
  }
  function key(k){
    if(k===' '||k==='Enter')return commit(rows[index]);
    if(k==='ArrowDown'||k==='ArrowUp')return highlight(index+(k==='ArrowDown'?1:-1));
    if(k==='Home'||k==='End')return highlight(k==='Home'?0:rows.length-1);
    const now=performance.now();
    search=(now-typedAt<700?search:'')+k.toLowerCase();
    typedAt=now;
    const next=rows.findIndex(r=>r.option.label.toLowerCase().startsWith(search));
    if(next>=0)highlight(next);
  }
  current={select,close,key};
  highlight(index);
  const outside=e=>{if(!button.contains(e.target)&&!list.contains(e.target))close()};
  listen(document,'pointerdown',outside);
  listen(document,'focusin',outside);
  listen(document,'scroll',e=>{
    if(e.target===list)return;
    const rect=button.getBoundingClientRect();
    if(rect.top!==a.top||rect.left!==a.left)close();
  });
  listen(list,'mousedown',e=>{if(e.target!==list)e.preventDefault()});
  listen(window,'blur',e=>{if(e.target===window)close()});
  listen(window,'resize',close);
  listen(window,'pagehide',close);
  const fieldset=button.closest('fieldset');
  if(fieldset){
    const observer=new MutationObserver(()=>{if(button.matches(':disabled'))close()});
    observer.observe(fieldset,{attributes:true,attributeFilter:['disabled']});
    scope.signal.addEventListener('abort',()=>observer.disconnect());
  }
}
