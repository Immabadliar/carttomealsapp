import {Buffer} from 'node:buffer'
import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {AppStoreServerAPIClient,Environment,SignedDataVerifier} from '@apple/app-store-server-library'

async function run() {
  const mobile=parseEnv(readFileSync('.env','utf8'))
  const secrets=mobile
  const {APPLE_IAP_KEY_BASE64:key,APPLE_IAP_KEY_ID:keyId,APPLE_IAP_ISSUER_ID:issuer}=secrets
  const bundle=mobile.EXPO_PUBLIC_BUNDLE_ID
  if(secrets.APPLE_BILLING_ENVIRONMENT==='Production') throw new Error('Use the Sandbox project for the notification test.')
  if(!key||!keyId||!issuer||!bundle)throw new Error('Complete the Sandbox IAP configuration.')
  const source=readFileSync('supabase/functions/_shared/apple-roots.ts','utf8')
  const roots=Array.from(source.matchAll(/'([A-Za-z0-9+/=]+)'/g),match=>Buffer.from(match[1],'base64'))
  const client=new AppStoreServerAPIClient(Buffer.from(key,'base64').toString(),keyId,issuer,bundle,Environment.SANDBOX)
  const verifier=new SignedDataVerifier(roots,true,Environment.SANDBOX,bundle)
  const {testNotificationToken}=await client.requestTestNotification()
  for(let i=0;i<8;i++){
    await new Promise(resolve=>setTimeout(resolve,2500))
    const receipt=await client.getTestNotificationStatus(testNotificationToken)
    if(receipt.signedPayload && receipt.sendAttempts?.length){
      const event=await verifier.verifyAndDecodeNotification(receipt.signedPayload)
      if(event.notificationType!=='TEST')throw new Error('Unexpected notification type.')
      if(receipt.sendAttempts.some(attempt=>attempt.sendAttemptResult==='SUCCESS')){console.log('Apple signed TEST notification verified. Apple recorded successful HTTPS delivery.');return}
    }
  }
  throw new Error('Apple did not report successful delivery. Check the sandbox notification endpoint and try again.')
}
run().catch(error=>{console.error(error instanceof Error && error.name==='Error' ? error.message : 'Apple test failed. Check the Sandbox credential and notification setup.');process.exitCode=1})
