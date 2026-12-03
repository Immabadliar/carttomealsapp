import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {parseEnv} from 'node:util'

const existing=process.argv.includes('--existing')
const output=existing?'dist':mkdtempSync(join(tmpdir(),'cartmenu-release-'))
try{
  if(!existing){
    const result=spawnSync('npx',['--no-install','expo','export','--platform','ios','--output-dir',output],{
      stdio:'inherit',env:{...process.env,EXPO_PUBLIC_DEMO:'1',EXPO_NO_TELEMETRY:'1'},
    })
    assert.equal(result.status,0,'iOS release export failed.')
  }
  const path=join(output,'_expo','static','js','ios')
  const bundles=readdirSync(path).filter(name=>name.endsWith('.hbc'))
  assert.equal(bundles.length,1,'Expected one production Hermes bundle.')
  const binary=readFileSync(join(path,bundles[0]))
  for(const label of ['Demo controls','Demo bypass','Exit demo','Load sample cart','Reset local test data','Replay onboarding','Purchase outcome','Open paywall','Use App Store behavior','$14.99 per month','$179.88 per year','cartmenu.demo.guest'])
    assert.equal(binary.includes(label),false,`Found development control in release bundle: ${label}`)
  if(existsSync('.env')){
    const configured=parseEnv(readFileSync('.env','utf8'))
    for(const key of ['APPLE_IAP_KEY_BASE64','APPLE_SIGNIN_KEY_BASE64']){
      if(configured[key])assert.equal(binary.includes(configured[key]),false,'Server secret was present in iOS bundle: '+key)
    }
  }
  console.log('iOS release bundle omits demo controls and simulated purchases.')
}finally{
  if(!existing)rmSync(output,{recursive:true,force:true})
}
