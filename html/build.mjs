import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'

const {outputFiles} = await build({
  loader: {'.png':'dataurl'},
  entryPoints: ['main.mjs'], bundle: true, write: false, minify: true, target: 'es2021'
})
const page = await readFile('shell.html','utf8')
const license = await readFile('node_modules/three/LICENSE','utf8')
const script = outputFiles[0].text.replaceAll('</script', '<\\/script')
await writeFile('index.html', page.replace('<!-- bundle -->', () => '<!--\n' + license + '\n-->\n<script>' + script + '</script>'))
