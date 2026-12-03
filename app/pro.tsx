import {useCallback,useEffect,useRef,useState} from 'react'
import {ActivityIndicator,KeyboardAvoidingView,Linking,ScrollView,StyleSheet,Text,View} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {router} from 'expo-router'
import * as SQLite from 'expo-sqlite/kv-store'
import type {ProductSubscription} from 'expo-iap'
import {AuthForm} from '../core/auth-form'
import {BillingObserver,buySubscription,loadSubscriptionProducts,localizedCharge,purchaseError,restoreSubscription,statusForAccount,subscriptionId} from '../core/billing'
import {cloud} from '../core/cloud'
import {useProSession} from '../core/pro-session'
import {Action,Footer,Wordmark,palette,pillRadius,spacing,typography,uiStyles} from '../core/ui'

export default function Pro(){
  const flow=useProSession()
  const [user,setUser]=useState<string|null>(null)
  const [products,setProducts]=useState<ProductSubscription[]>([])
  const [requiresSignIn,setRequiresSignIn]=useState(false)
  const [restoring,setRestoring]=useState(flow.visit?.intent==='restore')
  const [busy,setBusy]=useState(false)
  const [active,setActive]=useState(false)
  const [loading,setLoading]=useState(true)
  const [priceError,setPriceError]=useState('')
  const [status,setStatus]=useState('')
  const [attempt,setAttempt]=useState(0)
  const delivered=useRef(false)
  const simulation=__DEV__?flow.scenario:null
  const chosen=products.find(product=>product.id===subscriptionId)
  const activation=flow.visit?.activation
  const entitlement=!!simulation?.active||active
  const accept=useCallback((text:string,isActive=false)=>{
    setStatus(text)
    if(isActive){
      setActive(true);setBusy(false)
      if(activation&&!delivered.current){delivered.current=true;activation()}
    }
  },[activation])
  useEffect(()=>{
    if(!cloud)return
    const {data}=cloud.auth.onAuthStateChange((_event,session)=>setUser(session?.user.id??null))
    return ()=>data.subscription.unsubscribe()
  },[])
  useEffect(()=>{
    if(simulation)return
    let alive=true
    void loadSubscriptionProducts().then(value=>{
      if(alive){setProducts(value);setPriceError('');setLoading(false)}
    },(error:unknown)=>{
      if(alive){setProducts([]);setPriceError(error instanceof Error?error.message:'Couldn’t load App Store prices.');setLoading(false)}
    })
    return ()=>{alive=false}
  },[simulation,attempt])
  useEffect(()=>{
    if(!user||simulation)return
    let alive=true
    void statusForAccount().then(value=>{if(alive)setActive(value.active)}).catch(()=>{})
    return ()=>{alive=false}
  },[user,simulation])
  function leave(bypass=false){
    if(entitlement&&activation&&!delivered.current){delivered.current=true;activation()}
    void SQLite.default.removeItem('cartmenu.pending-purchase').catch(()=>{})
    if(!flow.visit?.gate||entitlement||(__DEV__&&bypass))flow.visit?.finish()
    flow.close()
  }
  async function perform(restore=false){
    if(busy)return
    if(__DEV__&&simulation){
      if(simulation.outcome==='active'){flow.setScenario({...simulation,active:true});accept(restore?'Purchases restored.':'Pro is active.',true);return}
      accept({pending:'Waiting for Apple to approve your purchase.',cancelled:'Purchase canceled.',failed:'The purchase couldn’t be completed.',expired:'This subscription has expired.'}[simulation.outcome])
      return
    }
    if(!user){
      const intent=restore?'restore':subscriptionId
      if(intent)await SQLite.default.setItem('cartmenu.pending-purchase',intent).catch(()=>{})
      setRestoring(restore);setRequiresSignIn(true);return
    }
    void SQLite.default.removeItem('cartmenu.pending-purchase').catch(()=>{})
    setBusy(true);setStatus('')
    try{
      if(restore){
        const result=await restoreSubscription()
        accept(result.active?'Purchases restored.':result.found?'This subscription has expired.':'No active subscription was found.',result.active)
      }else if(chosen){
        const pending=await buySubscription(chosen.id,user)
        if(pending)setStatus('Waiting for Apple to approve your purchase.')
      }
    }catch(error){setStatus(purchaseError(error))}
    finally{setBusy(false)}
  }
  const showAuth=requiresSignIn&&!user
  const incomplete=!simulation&&!loading&&!chosen
  const retry=()=>{setPriceError('');setLoading(true);setAttempt(old=>old+1)}
  function startAccount(){
    if(flow.visit?.signup)void SQLite.default.setItem('cartmenu.pending-purchase',subscriptionId??'membership').catch(()=>{})
    setRestoring(false);setRequiresSignIn(true)
  }
  return <SafeAreaView style={uiStyles.surface}>
    <BillingObserver user={user} enabled={!simulation} onStatus={accept}/>
    <KeyboardAvoidingView style={uiStyles.surface} enabled={showAuth} behavior="padding">
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.scroll}>
        <View style={styles.header}><Wordmark/><Action label="Close" kind="text" onPress={()=>leave()}/></View>
        {showAuth?<AuthForm mode={!restoring&&flow.visit?.signup?'signup':'signin'} enabled={!!cloud} done={()=>setRequiresSignIn(false)} guest={()=>{void SQLite.default.removeItem('cartmenu.pending-purchase').catch(()=>{});setRequiresSignIn(false)}} backLabel="Back to subscription"/>:<>
          <View style={styles.intro}>
            <Text accessibilityRole="header" style={typography.title}>Cart Menu Pro</Text>
            <Text style={typography.body}>Scan your groceries, see what you can cook, and save your carts.</Text>
          </View>
          {entitlement?<View style={styles.notice}><Text style={typography.label}>Your subscription is active</Text></View>:<>
            <View style={styles.offer}>
              <Text style={styles.offerName}>Cart Menu Pro</Text>
              <Text style={styles.offerPrice}>{__DEV__&&simulation?'$3.99 per month':chosen?localizedCharge(chosen):loading?'Loading price…':'Price unavailable'}</Text>
            </View>
            {!simulation&&loading&&<ActivityIndicator accessibilityLabel="Loading App Store prices" color={palette.ink}/>}
            {incomplete&&<View style={styles.notice}><Text accessibilityLiveRegion="polite" style={typography.body}>{priceError||'This subscription is unavailable in your App Store.'}</Text><Action label="Retry prices" kind="text" onPress={retry}/></View>}
          </>}
          {!!status&&<Text accessibilityLiveRegion="polite" style={typography.body}>{status}</Text>}
          <Text selectable style={typography.detail}>Subscriptions renew automatically until canceled in Apple Account settings.</Text>
          <View style={styles.links}>
            <Action label="Restore purchases" kind="text" disabled={busy} onPress={()=>void perform(true)}/>
            <Action label="Privacy" kind="text" onPress={()=>router.push('/privacy')}/>
            <Action label="Terms" kind="text" onPress={()=>router.push('/terms')}/>
          </View>
          {entitlement&&<Action label="Manage subscription" kind="text" onPress={()=>void Linking.openURL('https://apps.apple.com/account/subscriptions')}/>}
          {!entitlement&&!user&&<Action label={flow.visit?.signup?'Create account':'Sign in'} kind="text" onPress={startAccount}/>}
        </>}
      </ScrollView>
      {!showAuth&&<Footer>
        {entitlement?<Action label="Continue" kind="primary" onPress={()=>leave()}/>:<Action label={busy?'Please wait…':user&&restoring?'Continue restoring':'Subscribe with Apple'} kind="primary" disabled={busy||(!simulation&&!chosen&&!(user&&restoring))} onPress={()=>void perform(!!user&&restoring)}/>}
        {__DEV__&&!entitlement&&<Action label="Demo bypass" kind="text" onPress={()=>{flow.bypass();leave(true)}}/>}
      </Footer>}
    </KeyboardAvoidingView>
  </SafeAreaView>
}
const styles=StyleSheet.create({
  header:{minHeight:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:spacing.sm},
  intro:{gap:spacing.xs,paddingBottom:spacing.xs},scroll:{...uiStyles.content,gap:spacing.md},
  offer:{padding:spacing.lg,minHeight:72,flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:spacing.sm,borderRadius:pillRadius,backgroundColor:'#121212'},
  offerName:{...typography.heading,fontSize:18,color:palette.white},offerPrice:{...typography.label,color:palette.white},
  notice:{padding:spacing.md,backgroundColor:palette.sage,borderRadius:12,gap:spacing.xs},
  links:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',paddingVertical:spacing.xs},
})
