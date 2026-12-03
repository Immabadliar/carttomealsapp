import test from 'node:test'
import assert from 'node:assert/strict'
import {Buffer} from 'node:buffer'
import {Environment,SignedDataVerifier} from '@apple/app-store-server-library'
import {appleRoots} from '../supabase/functions/_shared/apple-roots.ts'

test('Apple verifier rejects tampered transaction and unsigned notification inputs',async()=>{
  const trust=new SignedDataVerifier(appleRoots.map(root=>Buffer.from(root,'base64')),true,Environment.SANDBOX,'com.cartmenu.app')
  const encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url')
  const unsigned=encode({alg:'none'})+'.'+encode({notificationType:'TEST'})+'.'
  await assert.rejects(trust.verifyAndDecodeNotification(unsigned))
  const modified=encode({alg:'ES256',x5c:[]})+'.'+encode({bundleId:'com.cartmenu.app',environment:'Sandbox',productId:'com.cartmenu.app.pro.monthly'})+'.invalid'
  await assert.rejects(trust.verifyAndDecodeTransaction(modified))
})
