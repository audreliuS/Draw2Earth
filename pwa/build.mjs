import {mkdir, readFile, writeFile, readdir, mkdtemp, rename, chmod} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dist = resolve(here, '../dist')
const out = resolve(process.argv[2] || join(here,'../_site'))
await mkdir(dirname(out), {recursive:true})
// Always stage in a new folder so old files and build scripts cannot become public.
const stage = await mkdtemp(join(dirname(out),'.pages-'))
const hashes = {}
const digest = buffer => createHash('sha256').update(buffer).digest('hex')
async function add(name, contents) {
  if (!/^[a-z0-9.-]+$/i.test(name)) throw Error('Unexpected path: '+name)
  hashes[name] = digest(contents)
  await writeFile(join(stage,name),contents)
}
function once(input, needle, replacement) {
  if (input.split(needle).length !== 2) throw Error('Review the integration at '+needle)
  return input.replace(needle, () => replacement)
}
for (const name of (await readdir(dist)).sort()) {
  if (!/\.(html|mjs|css|svg|ttf|jpg|bin|json|txt)$/.test(name)) throw Error('Review new asset '+name)
  let content = await readFile(join(dist,name))
  if (name === 'index.html') {
    content = once(content.toString(), '</head>', `
<link rel="manifest" href="./manifest.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Draw2Earth">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="mobile-web-app-capable" content="yes">
<link rel="stylesheet" href="./install.css">
<script src="./install.js" defer></script>
</head>`)
    content = once(content,'<nav>',`<nav><button id="pwa-install" data-state="pending" aria-label="Uygulamayı yükle" hidden>
<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>
<span>Uygulamayı yükle</span></button>`)
  }
  await add(name,content)
}
for (const file of ['install.css','install.js','manifest.webmanifest','apple-touch-icon.png','icon-192.png','icon-512.png','maskable-512.png']) {
  await add(file, await readFile(join(here,file)))
}
const template = await readFile(join(here,'sw.js'),'utf8')
const id = digest(template+JSON.stringify(hashes)).slice(0,20)
await writeFile(join(stage,'sw.js'),once(once(template, '__D2E_VERSION__',id),'__D2E_HASHES__',JSON.stringify(hashes)))
await chmod(stage,0o755)
await rename(stage,out)
console.log('Draw2Earth Pages',id,Object.keys(hashes).length,'offline assets',out)
