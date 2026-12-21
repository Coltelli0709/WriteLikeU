const fs=require('node:fs')
const path=require('node:path')

function storage(configDir,downloads,appRoot) {
  fs.mkdirSync(configDir,{recursive:true})
  const config=path.join(configDir,'settings.json')
  const defaults={libraries:path.join(configDir,'libraries'),exports:path.join(downloads,'WriteLikeU')}
  const stored=fs.existsSync(config)?JSON.parse(fs.readFileSync(config,'utf8')):{}
  const paths={...defaults}
  function check(folder){
    if(typeof folder!=='string'||!path.isAbsolute(folder))throw Error('无效的目录')
    const canonical=fs.realpathSync(folder)
    const rel=path.relative(appRoot,canonical)
    if(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep))throw Error('请在软件发布目录之外存储数据')
    return canonical
  }
  function replace(file,data){
    const temp=file+'.'+require('node:crypto').randomUUID()+'.tmp'
    fs.writeFileSync(temp,data,{flag:'wx'})
    fs.renameSync(temp,file)
  }
  for(const key of Object.keys(paths)){
    if(stored[key]&&path.isAbsolute(stored[key]))paths[key]=stored[key]
  }
  const save=()=>replace(config,JSON.stringify({version:1,...paths},null,2))
  if(!fs.existsSync(config))save()
  function directory(key){
    if(paths[key]===defaults[key])fs.mkdirSync(paths[key],{recursive:true})
    return check(paths[key])
  }
  function set(key,folder){
    if(!Object.hasOwn(defaults,key))throw Error('无效的配置项')
    const dir=check(folder)
    fs.accessSync(dir,fs.constants.W_OK)
    paths[key]=dir
    save()
  }
  const valid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
  function books(op,id,json){
    const dir=directory('libraries')
    if(op==='list'){
      return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
        const key=entry.name.slice(0,-4)
        if(!entry.isFile()||!entry.name.endsWith('.wlu')||!valid.test(key))return []
        const file=path.join(dir,entry.name)
        return [[key,fs.statSync(file).size>30*1024*1024?'':fs.readFileSync(file,'utf8')]]
      })
    }
    if(!valid.test(id))throw Error('无效库编号')
    const file=path.join(dir,id+'.wlu')
    if(op==='move'){
      if(id===json.to||!valid.test(json.to))throw Error('目标库无效')
      const dest=path.join(dir,json.to+'.wlu')
      const previous=fs.existsSync(dest)?fs.readFileSync(dest,'utf8'):null
      if(!fs.existsSync(file))throw Error('原库已移除，请刷新')
      // Write the destination first. A power failure may duplicate a glyph, never lose it.
      books('put',json.to,json.target)
      try{books('put',id,json.remaining)}
      catch(e){
        try{if(previous===null)fs.unlinkSync(dest);else replace(dest,previous)}
        catch{throw Error('原库未变更，目标库可能已有副本，请重新载入')}
        throw e
      }
      return
    }
    if(op==='put'&&typeof json==='string'&&json.length<=30*1024*1024){
      const book=JSON.parse(json)
      if(book.format!=='WriteLikeU'||book.version!==1)throw Error('无效字体库')
      replace(file,json)
    }else if(op==='delete')fs.unlinkSync(file)
    else throw Error('无效操作')
  }
  function output(name){
    const dir=directory('exports')
    const {name:base,ext}=path.parse(path.basename(name))
    if(!/^\.(pdf|ttf|zip|wlu|png)$/i.test(ext))throw Error('无效导出格式')
    let dest=path.join(dir,base+ext)
    for(let i=1;fs.existsSync(dest);i++)dest=path.join(dir,base+' ('+i+')'+ext)
    return dest
  }
  return {get:()=>({...paths,config}),set,books,output}
}
module.exports=storage
