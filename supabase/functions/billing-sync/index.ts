import {db,environment,requester,RequestError,serve} from '../_shared/http.ts'
import {reconcile,verifier} from '../_shared/apple-billing.ts'
import type {JWSTransactionDecodedPayload} from 'npm:@apple/app-store-server-library@3.1.0'
serve(async(req,body)=>{
  const user=await requester(req)
  if(body.action==='status'){
    const {data,error}=await db().rpc('subscription_status',{owner:user.id,billing_environment:environment()})
    if(error)throw error
    return data
  }
  if(typeof body.transaction!=='string'||body.transaction.length>28000)throw new RequestError('Provide a signed Apple transaction.')
  const trust=await verifier()
  let tx:JWSTransactionDecodedPayload
  try{tx=await trust.verifyAndDecodeTransaction(body.transaction)}catch{throw new RequestError('Apple transaction verification failed.')}
  return await reconcile(tx,user.id,trust)
})
