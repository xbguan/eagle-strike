import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const { build } = await import('esbuild')
await build({
  entryPoints:['Tools/rules.mjs'], format:'iife',globalName:'FlightRules',
  bundle:true, target:'safari15', outfile:'Assets/Resources/FlightRules.txt',minify:true
})
