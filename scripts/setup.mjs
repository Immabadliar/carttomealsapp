import {spawnSync} from 'node:child_process'
import {constants,copyFileSync,chmodSync,existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {parseEnv} from 'node:util'
const publicFile = '.env'
const functions = ['plans','account','billing-sync','apple-notifications']
const inputs = {
  EXPO_PUBLIC_BUNDLE_ID:'Apple Developer → Certificates, Identifiers & Profiles → Identifiers → Bundle ID.',
  EXPO_PUBLIC_SUPABASE_URL:'Supabase project → Connect → Project URL.',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'Supabase project → Connect → Publishable key.',
  EXPO_PUBLIC_PRO_MONTHLY_ID:'App Store Connect → Apps → Cart Menu → Subscriptions → monthly Product ID.',
  EXPO_PUBLIC_PRO_ANNUAL_ID:'App Store Connect → Apps → Cart Menu → Subscriptions → yearly Product ID.',
  EXPO_PUBLIC_PRIVACY_URL:'Public HTTPS privacy policy URL.',
  EXPO_PUBLIC_TERMS_URL:'Public HTTPS terms URL.',
  EXPO_PUBLIC_SUPPORT_EMAIL:'Your public support inbox.',
  EXPO_PUBLIC_LEGAL_OPERATOR:'Owner-confirmed legal operator name.',
  EXPO_PUBLIC_LEGAL_EFFECTIVE_DATE:'Owner-confirmed effective date.',
  APPLE_NUMERIC_APP_ID:'App Store Connect → Apps → Cart Menu → General → App Information → Apple ID. Required in Production.',
  APPLE_IAP_ISSUER_ID:'App Store Connect → Users and Access → Integrations → In-App Purchase → Issuer ID.',
  APPLE_IAP_KEY_ID:'App Store Connect → Users and Access → Integrations → In-App Purchase → key ID.',
  APPLE_IAP_KEY_BASE64:'Base64 of the In-App Purchase key .p8.',
  APPLE_SIGNIN_TEAM_ID:'Apple Developer → Account → Membership details → Team ID.',
  APPLE_SIGNIN_KEY_ID:'Apple Developer → Certificates, Identifiers & Profiles → Keys → Sign in with Apple key ID.',
  APPLE_SIGNIN_KEY_BASE64:'Base64 of the Sign in with Apple key .p8.',
}
const mobile = Object.fromEntries(Object.entries(inputs).filter(([name])=>name.startsWith('EXPO_PUBLIC_')))
const authFields=['APPLE_SIGNIN_TEAM_ID','APPLE_SIGNIN_KEY_ID','APPLE_SIGNIN_KEY_BASE64']
const purchaseFields=['APPLE_IAP_ISSUER_ID','APPLE_IAP_KEY_ID','APPLE_IAP_KEY_BASE64']
const fields=(file)=>existsSync(file)?parseEnv(readFileSync(file,'utf8')):{}
function run(cmd,args,env=process.env) {
  const result=spawnSync(cmd,args,{stdio:'inherit',env})
  if(result.error)throw new Error(`${cmd} is unavailable. Install it and retry.`)
  if(result.status!==0)throw new Error(`${cmd} ${args.slice(0,2).join(' ')} exited with status ${result.status}.`)
}
function init() {
  if(!existsSync(publicFile)){copyFileSync(publicFile+'.example',publicFile,constants.COPYFILE_EXCL);chmodSync(publicFile,0o600);console.log('Created .env')}
}
function printURLs(ref) {
  if(!/^[a-z0-9]{20}$/.test(ref))throw new Error('Expected a 20-character Supabase project ref.')
  console.log(`App Store Connect notification URL for this environment: https://${ref}.supabase.co/functions/v1/apple-notifications`)
}
function withServerEnv(values,environment,action) {
  const allowed=[...authFields,...purchaseFields,...(environment==='Production'?['APPLE_NUMERIC_APP_ID']:[])]
  const secrets=Object.fromEntries(allowed.filter(name=>values[name]).map(name=>[name,values[name]]))
  Object.assign(secrets,{
    APPLE_BILLING_ENVIRONMENT:environment,
    APPLE_BUNDLE_ID:values.EXPO_PUBLIC_BUNDLE_ID,
    APPLE_PRO_MONTHLY_ID:values.EXPO_PUBLIC_PRO_MONTHLY_ID,
    APPLE_PRO_ANNUAL_ID:values.EXPO_PUBLIC_PRO_ANNUAL_ID,
  })
  const directory=mkdtempSync(join(tmpdir(),'cartmenu-secrets-'))
  const file=join(directory,'secrets.env')
  try{
    writeFileSync(file,Object.entries(secrets).filter(([,value])=>value).map(([key,value])=>`${key}=${JSON.stringify(value)}`).join('\n'),{mode:0o600})
    action(file)
  }finally{rmSync(directory,{recursive:true,force:true})}
}
function report(names,values) {
  let missing=0
  for(const name of names) {
    const set=!!values[name]
    if(!set)missing++
    console.log(`${set?'Set':'Missing'} ${name}${set?'':' • '+inputs[name]}`)
  }
  return missing
}
const [operation,mode='demo']=process.argv.slice(2)
try{
  switch(operation){
    case 'init':init();break
    case 'urls':printURLs(mode);break
    case 'demo':
    case 'ios': {
      if(process.platform!=='darwin')throw new Error('iPhone builds require macOS and compatible Xcode.')
      const flags=process.argv.slice(3)
      const env={...process.env,EXPO_PUBLIC_DEMO:operation==='demo'?'1':'0'}
      run('npx',['--no-install','expo','prebuild','--platform','ios','--no-install'],env)
      run('npx',['--no-install','expo','run:ios',...flags],env)
      break
    }
    case 'check': {
      const publicValues={...fields(publicFile),...process.env}
      const serverValues=fields(publicFile)
      if(!['demo','local','hosted','billing','release'].includes(mode))throw new Error('Choose demo, local, hosted, billing or release.')
      if(mode==='demo') {
        console.log('Demo requires no accounts or credentials.')
        const xcode=spawnSync('xcodebuild',['-version'],{encoding:'utf8'})
        const version=/Xcode (\d+)\.(\d+)/.exec(xcode.stdout??'')
        if(!version)throw new Error('Install Xcode, then select it using xcode-select.')
        const xcodeVersion=Number(version[1])*100+Number(version[2])
        const devices=spawnSync('xcrun',['simctl','list','devices','available','--json'],{encoding:'utf8'})
        if(xcodeVersion<1601)console.log('Install Xcode 16.1 or newer for React Native.')
        if(devices.status!==0)throw new Error('CoreSimulator is unavailable. Open Xcode and install an iOS runtime.')
        const available=Object.values(JSON.parse(devices.stdout).devices).flat().filter(device=>device.name.startsWith('iPhone'))
        if(!available.length)console.log('Create an iPhone simulator in Xcode → Window → Devices and Simulators.')
        else console.log(`Available iPhone simulators: ${available.map(device=>device.name).join(', ')}`)
        if(xcodeVersion<1601||!available.length)process.exitCode=1
      }
      if(mode==='local'){
        run('docker',['info','--format','{{.ServerVersion}}'])
        run('npx',['--no-install','supabase','--version'])
      }
      if(['hosted','billing','release'].includes(mode)){
        const names=mode==='hosted'?['EXPO_PUBLIC_SUPABASE_URL','EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY','EXPO_PUBLIC_BUNDLE_ID']:Object.keys(mobile)
        let missing=report(names,publicValues)
        if(mode!=='hosted')missing+=report([...authFields,...purchaseFields,...(mode==='release'?['APPLE_NUMERIC_APP_ID']:[])],serverValues)
        const match=/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(publicValues.EXPO_PUBLIC_SUPABASE_URL??'')
        if(match)printURLs(match[1])
        else if(publicValues.EXPO_PUBLIC_SUPABASE_URL){console.log('Set the canonical Supabase HTTPS Project URL from Connect.');missing++}
        if(missing)process.exitCode=1
      }
      break
    }
    case 'local':
      const start=spawnSync('npx',['--no-install','supabase','start','--output-format','json'],{encoding:'utf8'})
      if(start.status!==0){
        if(/docker.*not found|docker.*unavailable|DockerLifecycleInspectError/i.test(start.stdout+start.stderr))throw new Error('Supabase needs a running Docker or Podman installation.')
        throw new Error('Local Supabase could not start. Check your container engine and Supabase CLI status.')
      }
      run('npx',['--no-install','supabase','migration','up'])
      console.log('Serve local functions in a separate terminal with npm run backend:serve.')
      break
    case 'serve':
      withServerEnv({...fields(publicFile+'.example'),...fields(publicFile)},'Sandbox',file=>
        run('npx',['--no-install','supabase','functions','serve','--no-verify-jwt','--env-file',file]))
      break
    case 'deploy':
    case 'deploy-production': {
      const production=operation==='deploy-production'
      const linkFile='supabase/.temp/linked-project.json', legacyFile='supabase/.temp/project-ref'
      const ref=existsSync(linkFile)?JSON.parse(readFileSync(linkFile,'utf8')).ref:existsSync(legacyFile)?readFileSync(legacyFile,'utf8').trim():null
      if(!ref||! /^[a-z0-9]{20}$/.test(ref))throw new Error('Link the intended Supabase project first.')
      const values=fields(publicFile)
      if(values.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')!==`https://${ref}.supabase.co`)throw new Error('The linked project differs from EXPO_PUBLIC_SUPABASE_URL.')
      const environment=production?'Production':'Sandbox'
      if(values.APPLE_BILLING_ENVIRONMENT&&values.APPLE_BILLING_ENVIRONMENT!==environment)throw new Error(`Set APPLE_BILLING_ENVIRONMENT=${environment} in .env.`)
      if(production&&report([...Object.keys(mobile),...authFields,...purchaseFields,'APPLE_NUMERIC_APP_ID'],values))throw new Error('Complete release configuration first.')
      console.log(`Linked ${environment} target: ${ref}`)
      printURLs(ref)
      run('npx',['--no-install','supabase','db','push',`--remote=${ref}`,'--skip-vault','--dry-run'])
      run('npx',['--no-install','supabase','db','push',`--remote=${ref}`,'--skip-vault'])
      withServerEnv(values,environment,file=>{
        run('npx',['--no-install','supabase','secrets','set',`--remote=${ref}`,'--env-file',file])
        run('npx',['--no-install','supabase','functions','deploy',`--remote=${ref}`,'--use-api','--no-verify-jwt',...functions])
      })
      break
    }
    default:throw new Error('Unknown Cart Menu setup command.')
  }
}catch(error){console.error(error.message);process.exitCode=1}
