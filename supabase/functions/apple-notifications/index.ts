import {RequestError,serve} from '../_shared/http.ts'
import {verifier,writeTransaction} from '../_shared/apple-billing.ts'
import type {ResponseBodyV2DecodedPayload} from 'npm:@apple/app-store-server-library@3.1.0'
serve(async(_req,body)=>{
  if(typeof body.signedPayload!=='string'||body.signedPayload.split('.').length!==3)throw new RequestError('Provide a signed Apple notification.')
  const trust=await verifier()
  let event:ResponseBodyV2DecodedPayload
  try{event=await trust.verifyAndDecodeNotification(body.signedPayload)}catch{throw new RequestError('Apple notification verification failed.')}
  const data=event.data
  if(!data?.signedTransactionInfo)return {received:true}
  const tx=await trust.verifyAndDecodeTransaction(data.signedTransactionInfo)
  if(!tx.appAccountToken)return {received:true}
  const renewal=data.signedRenewalInfo?await trust.verifyAndDecodeRenewalInfo(data.signedRenewalInfo):undefined
  if(renewal&&renewal.originalTransactionId!==tx.originalTransactionId)throw new RequestError('Renewal does not match the subscription.')
  if(!event.notificationUUID||!event.signedDate)throw new RequestError('Notification identifier or date is unavailable.')
  await writeTransaction(tx,{event:event.notificationUUID,date:event.signedDate,renewal,status:data.status})
  return {received:true}
})
