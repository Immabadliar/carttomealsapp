import {useEffect} from 'react'
import {fetchProducts,finishTransaction,getAvailablePurchases,initConnection,purchaseErrorListener,purchaseUpdatedListener,requestPurchase,syncIOS} from 'expo-iap'
import type {ProductSubscription,Purchase} from 'expo-iap'
import {invoke} from './cloud'

export const subscriptionId=process.env.EXPO_PUBLIC_PRO_MONTHLY_ID
const restorableIds=[subscriptionId,process.env.EXPO_PUBLIC_PRO_ANNUAL_ID].filter(Boolean)
type Status={active:boolean;until?:string}
export async function loadSubscriptionProducts():Promise<ProductSubscription[]> {
  if(!subscriptionId)throw new Error('Subscription products haven’t been configured.')
  if(!await initConnection())throw new Error('The App Store connection is unavailable.')
  const products=await fetchProducts({skus:[subscriptionId],type:'subs'}) as ProductSubscription[]|null
  const available=products?.filter(product=>product.id===subscriptionId&&product.displayPrice?.trim())??[]
  if(!available.length)throw new Error('The App Store returned no prices for this build.')
  return available
}
export function localizedCharge(product:ProductSubscription){
  const unit=product.platform==='ios'?product.subscriptionPeriodUnitIOS?.toLowerCase():undefined
  const duration=product.platform==='ios'?Number(product.subscriptionPeriodNumberIOS):1
  const interval=unit&&unit!=='empty'?unit:'month'
  return duration>1?`${product.displayPrice} every ${duration} ${interval}s`:`${product.displayPrice} per ${interval}`
}
export async function statusForAccount(){
  return invoke<Status>('billing-sync',{action:'status'})
}
async function verify(purchase:Purchase){
  if(purchase.purchaseState==='pending')throw new Error('Waiting for Apple to approve your purchase.')
  if(!purchase.purchaseToken)throw new Error('Apple hasn’t issued a transaction yet.')
  const result=await invoke<Status>('billing-sync',{transaction:purchase.purchaseToken})
  await finishTransaction({purchase,isConsumable:false})
  return result
}
export async function buySubscription(sku:string,user:string){
  const requested=await requestPurchase({request:{apple:{sku,appAccountToken:user}},type:'subs'})
  return (Array.isArray(requested)?requested:requested?[requested]:[]).some(purchase=>purchase.purchaseState==='pending')
}
export async function restoreSubscription(){
  await initConnection()
  await syncIOS()
  const purchases=(await getAvailablePurchases()).filter(purchase=>restorableIds.includes(purchase.productId))
  let active=false
  for(const purchase of purchases)active=(await verify(purchase)).active||active
  return {active,found:purchases.length>0}
}
export function purchaseError(error:unknown){
  const issue=error as {code?:string;message?:string}
  return String(issue.code).toLowerCase().includes('cancel')?'Purchase canceled.':issue.message||'The purchase couldn’t be completed.'
}
export function BillingObserver({user,enabled,onStatus}:{user:string|null;enabled:boolean;onStatus:(message:string,active?:boolean)=>void}){
  useEffect(()=>{
    if(!enabled||!user||!restorableIds.length)return
    const subscription=purchaseUpdatedListener(purchase=>{
      if(!restorableIds.includes(purchase.productId))return
      void verify(purchase).then(result=>onStatus(result.active?'Pro is active.':'This subscription has expired.',result.active),error=>onStatus(purchaseError(error)))
    })
    const errors=purchaseErrorListener(error=>onStatus(purchaseError(error)))
    void initConnection().catch(()=>{})
    return ()=>{subscription.remove();errors.remove()}
  },[enabled,user,onStatus])
  return null
}
