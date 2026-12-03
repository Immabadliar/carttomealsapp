import {useEffect} from 'react'
import {Platform} from 'react-native'
import {requireOptionalNativeModule} from 'expo-modules-core'
import type {ProductSubscription,Purchase} from 'expo-iap'
import {invoke} from './cloud'

export const purchaseBuildMessage='Apple subscriptions require a Cart Menu iOS build with in-app purchases. Open an updated development build or TestFlight build.'
export const applePurchasesAvailable=Platform.OS==='ios'&&requireOptionalNativeModule('ExpoIap')!==null
async function storeKit(){
  if(!applePurchasesAvailable)throw new Error(purchaseBuildMessage)
  return import('expo-iap')
}

export const subscriptionPlans=[
  {key:'monthly',name:'Monthly',interval:'month',id:process.env.EXPO_PUBLIC_PRO_MONTHLY_ID},
  {key:'yearly',name:'Yearly',interval:'year',id:process.env.EXPO_PUBLIC_PRO_ANNUAL_ID},
] as const
const subscriptionIds=subscriptionPlans.flatMap(plan=>plan.id?[plan.id]:[])
type Status={active:boolean;until?:string}
export async function loadSubscriptionProducts():Promise<ProductSubscription[]> {
  const {initConnection,fetchProducts}=await storeKit()
  if(!subscriptionIds.length)throw new Error('Subscription products haven’t been configured.')
  if(!await initConnection())throw new Error('The App Store connection is unavailable.')
  const products=await fetchProducts({skus:subscriptionIds,type:'subs'}) as ProductSubscription[]|null
  const available=products?.filter(product=>subscriptionIds.includes(product.id)&&product.displayPrice?.trim())??[]
  if(!available.length)throw new Error('The App Store returned no prices for this build.')
  return available
}
export function localizedCharge(product:ProductSubscription,intervalFallback:'month'|'year'){
  const unit=product.platform==='ios'?product.subscriptionPeriodUnitIOS?.toLowerCase():undefined
  const duration=product.platform==='ios'?Number(product.subscriptionPeriodNumberIOS):1
  const interval=unit&&unit!=='empty'?unit:intervalFallback
  return duration>1?`${product.displayPrice} every ${duration} ${interval}s`:`${product.displayPrice} per ${interval}`
}
export async function statusForAccount(user?:string){
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),10_000)
  try{return await invoke<Status>('billing-sync',{action:'status'},user,controller.signal)}
  finally{clearTimeout(timeout)}
}
async function verify(purchase:Purchase){
  if(purchase.purchaseState==='pending')throw new Error('Waiting for Apple to approve your purchase.')
  if(!purchase.purchaseToken)throw new Error('Apple hasn’t issued a transaction yet.')
  const result=await invoke<Status>('billing-sync',{transaction:purchase.purchaseToken})
  const {finishTransaction}=await storeKit()
  await finishTransaction({purchase,isConsumable:false})
  return result
}
export async function buySubscription(sku:string,user:string){
  const {requestPurchase}=await storeKit()
  const requested=await requestPurchase({request:{apple:{sku,appAccountToken:user}},type:'subs'})
  return (Array.isArray(requested)?requested:requested?[requested]:[]).some(purchase=>purchase.purchaseState==='pending')
}
export async function restoreSubscription(){
  const {initConnection,syncIOS,getAvailablePurchases}=await storeKit()
  await initConnection()
  await syncIOS()
  const purchases=(await getAvailablePurchases()).filter(purchase=>subscriptionIds.includes(purchase.productId))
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
    if(!enabled||!user||!subscriptionIds.length||!applePurchasesAvailable)return
    let alive=true
    const removeListeners:(()=>void)[]=[]
    void storeKit().then(async native=>{
      if(!alive)return
      const subscription=native.purchaseUpdatedListener(purchase=>{
        if(!subscriptionIds.includes(purchase.productId))return
        void verify(purchase).then(result=>{
          if(alive)onStatus(result.active?'Pro is active.':'This subscription has expired.',result.active)
        },error=>{if(alive)onStatus(purchaseError(error))})
      })
      removeListeners.push(()=>subscription.remove())
      const errors=native.purchaseErrorListener(error=>{if(alive)onStatus(purchaseError(error))})
      removeListeners.push(()=>errors.remove())
      await native.initConnection()
    }).catch(()=>{
      for(const remove of removeListeners.splice(0))remove()
    })
    return ()=>{alive=false;for(const remove of removeListeners.splice(0))remove()}
  },[enabled,user,onStatus])
  return null
}
