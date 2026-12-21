import fs from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { Data, Resource, NtExecutable, NtExecutableResource } from 'resedit'

const asset = ext => new URL('../static/icon.'+ext, import.meta.url)
const svg = fs.readFileSync(asset('svg'))
const render = value => new Resvg(svg, { fitTo: {mode:'width',value} }).render().asPng()
const ico = new Data.IconFile()
for (const n of [16,20,24,32,40,48,64,96,128,256]) {
  ico.icons.push({ planes:1, data: new Data.RawIconItem(render(n),n,n,32) })
}
fs.writeFileSync(asset('ico'), Buffer.from(ico.generate()))
fs.writeFileSync(asset('png'), render(512))

const target = process.argv[2]
if (target) {
  const exe = NtExecutable.from(fs.readFileSync(target), {ignoreCert:true})
  const res = NtExecutableResource.from(exe)
  const groups = Resource.IconGroupEntry.fromEntries(res.entries)
  if (!groups.length) throw Error('Missing Electron icon group')
  for (const {id,lang} of groups) {
    Resource.IconGroupEntry.replaceIconsForResource(res.entries,id,lang,ico.icons.map(item=>item.data))
  }
  res.outputResource(exe)
  fs.writeFileSync(target, Buffer.from(exe.generate()))
}
