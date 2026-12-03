import {AppStoreServerAPIClient,Environment,SignedDataVerifier,Status} from 'npm:@apple/app-store-server-library@3.1.0'
import type {JWSRenewalInfoDecodedPayload,JWSTransactionDecodedPayload} from 'npm:@apple/app-store-server-library@3.1.0'
import {Buffer} from 'node:buffer'
import {appleRoots} from './apple-roots.ts'
import {db,environment,RequestError} from './http.ts'

const requireEnv = (name:string) => {
  const value = Deno.env.get(name)
  if(!value)throw new RequestError('Apple billing is awaiting owner setup.',503)
  return value
}
export function billingConfig() {
  const bundle = requireEnv('APPLE_BUNDLE_ID')
  const env = environment()==='Production'?Environment.PRODUCTION:Environment.SANDBOX
  const app = env===Environment.PRODUCTION?Number(requireEnv('APPLE_NUMERIC_APP_ID')):undefined
  if(app!==undefined && (!Number.isSafeInteger(app)||app<1))throw new RequestError('Apple billing is awaiting owner setup.',503)
  const products = [requireEnv('APPLE_PRO_MONTHLY_ID'),Deno.env.get('APPLE_PRO_ANNUAL_ID')].filter(Boolean)
  return {bundle,env,app,products}
}
export async function verifier() {
  const {bundle,env,app} = billingConfig()
  const roots = appleRoots.map(certificate=>Buffer.from(certificate,'base64'))
  return new SignedDataVerifier(roots,true,env,bundle,app)
}
export function accepted(transaction:JWSTransactionDecodedPayload) {
  const {bundle,env,products} = billingConfig()
  if(transaction.bundleId!==bundle||transaction.environment!==env||!products.includes(transaction.productId??'')||
    !transaction.originalTransactionId||!transaction.expiresDate||!transaction.signedDate||
    transaction.type!=='Auto-Renewable Subscription') throw new RequestError('Purchase does not match this app or environment.')
  return transaction as JWSTransactionDecodedPayload & {originalTransactionId:string;productId:string;expiresDate:number;signedDate:number}
}
export async function writeTransaction(transaction:JWSTransactionDecodedPayload, options:{owner?:string;event?:string;date?:number;renewal?:JWSRenewalInfoDecodedPayload;status?:Status} = {}) {
  const tx = accepted(transaction)
  const owner=tx.appAccountToken?.toLowerCase()
  if(!owner || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(owner) || (options.owner&&owner!==options.owner.toLowerCase()))
    throw new RequestError('This purchase cannot be linked to this account. Contact support.',409)
  const expires = options.status===Status.BILLING_GRACE_PERIOD ? Math.max(tx.expiresDate,options.renewal?.gracePeriodExpiresDate??0) : tx.expiresDate
  const {data,error}=await db().rpc('record_apple_event',{
    billing_environment:environment(),notification_id:options.event??null,owner,original:tx.originalTransactionId,
    product:tx.productId,event_date:new Date(options.date??tx.signedDate).toISOString(),
    expires:new Date(expires).toISOString(),revoked:options.status===Status.REVOKED||!!tx.revocationDate,
  })
  if(error?.code==='P0001')throw new RequestError(error.message,409)
  if(error)throw error
  return data
}
export async function reconcile(transaction:JWSTransactionDecodedPayload, owner:string, trust:SignedDataVerifier) {
  const tx=accepted(transaction)
  if(tx.appAccountToken?.toLowerCase()!==owner.toLowerCase())throw new RequestError('This purchase cannot be linked to this account. Contact support.',409)
  const {env,bundle}=billingConfig()
  const client=new AppStoreServerAPIClient(
    new TextDecoder().decode(Uint8Array.from(atob(requireEnv('APPLE_IAP_KEY_BASE64')),c=>c.charCodeAt(0))),
    requireEnv('APPLE_IAP_KEY_ID'),requireEnv('APPLE_IAP_ISSUER_ID'),bundle,env,
  )
  const response=await client.getAllSubscriptionStatuses(tx.originalTransactionId)
  for (const group of response.data??[]) for(const last of group.lastTransactions??[]) {
    if(last.originalTransactionId!==tx.originalTransactionId||!last.signedTransactionInfo||!last.status)continue
    const latest=accepted(await trust.verifyAndDecodeTransaction(last.signedTransactionInfo))
    if(latest.originalTransactionId!==tx.originalTransactionId)continue
    const renewal=last.signedRenewalInfo?await trust.verifyAndDecodeRenewalInfo(last.signedRenewalInfo):undefined
    if(renewal&&renewal.originalTransactionId!==tx.originalTransactionId)throw new RequestError('Renewal does not match the subscription.')
    return await writeTransaction(latest,{owner,renewal,status:last.status,date:Math.max(latest.signedDate,renewal?.signedDate??0)})
  }
  throw new RequestError('Apple has not confirmed subscription status. Try restoring later.',503)
}
