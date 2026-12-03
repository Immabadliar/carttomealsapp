import type {ComponentRef} from 'react'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Alert,KeyboardAvoidingView,Linking,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {router,useFocusEffect} from 'expo-router'
import * as SQLite from 'expo-sqlite/kv-store'
import type {ProductSubscription} from 'expo-iap'
import {AuthForm} from '../core/auth-form'
import {BillingObserver,applePurchasesAvailable,buySubscription,loadSubscriptionProducts,localizedCharge,purchaseBuildMessage,purchaseError,restoreSubscription,statusForAccount,subscriptionPlans} from '../core/billing'
import {cloud} from '../core/cloud'
import {useProSession} from '../core/pro-session'
import {Action,Feedback,Skeleton,Wordmark,palette,pillRadius,spacing,typography,uiStyles} from '../core/ui'

export default function Pro(){
  const flow=useProSession()
  const [user,setUser]=useState<string|null>(null)
  const [selected,setSelected]=useState<'monthly'|'yearly'>(()=>subscriptionPlans.find(plan=>plan.id&&plan.id===flow.visit?.intent)?.key??'monthly')
  const [products,setProducts]=useState<ProductSubscription[]>([])
  const [requiresSignIn,setRequiresSignIn]=useState(false)
  const [restoring,setRestoring]=useState(flow.visit?.intent==='restore')
  const [busy,setBusy]=useState(false)
  const [activeUser,setActiveUser]=useState<string|null>(null)
  const [statusError,setStatusError]=useState(false)
  const [statusAttempt,retryStatus]=useState(0)
  const [loading,setLoading]=useState(true)
  const [priceError,setPriceError]=useState('')
  const [status,setStatus]=useState('')
  const [attempt,setAttempt]=useState(0)
  const delivered=useRef(false)
  const scroll=useRef<ComponentRef<typeof ScrollView>>(null)
  const purchasing=useRef(false)
  useFocusEffect(useCallback(()=>{scroll.current?.scrollTo({y:0,animated:false})},[]))
  const simulation=__DEV__?flow.scenario:null
  const purchasesUnavailable=!simulation&&!applePurchasesAvailable
  const plan=subscriptionPlans.find(item=>item.key===selected)!
  const chosen=products.find(product=>product.id===plan.id)
  const activation=flow.visit?.activation
  const entitlement=!!simulation?.active||!!user&&activeUser===user
  const accept=useCallback((text:string,isActive=false)=>{
    setStatus(text)
    if(isActive){
      setActiveUser(user);setBusy(false)
      if(activation&&!delivered.current){delivered.current=true;activation()}
    }
  },[activation,user])
  useEffect(()=>{
    if(!cloud)return
    const {data}=cloud.auth.onAuthStateChange((_event,session)=>setUser(session?.user.id??null))
    return ()=>data.subscription.unsubscribe()
  },[])
  useEffect(()=>{
    if(simulation||purchasesUnavailable)return
    let alive=true
    const timeout=setTimeout(()=>{
      if(!alive)return
      alive=false
      setPriceError('The App Store is taking longer than expected. Try loading the price again.')
      setLoading(false)
    },12_000)
    void loadSubscriptionProducts().then(value=>{
      if(alive){clearTimeout(timeout);setProducts(value);setPriceError('');setLoading(false)}
    },(error:unknown)=>{
      if(alive){clearTimeout(timeout);setProducts([]);setPriceError(error instanceof Error?error.message:'Couldn’t load App Store prices.');setLoading(false)}
    })
    return ()=>{alive=false;clearTimeout(timeout)}
  },[simulation,purchasesUnavailable,attempt])
  useEffect(()=>{
    if(!user||simulation)return
    let alive=true
    void statusForAccount(user).then(value=>{
      if(alive){setActiveUser(value.active?user:null);setStatusError(false)}
    }).catch(()=>{if(alive)setStatusError(true)})
    return ()=>{alive=false}
  },[user,simulation,statusAttempt])
  function leave(bypass=false){
    if(entitlement&&activation&&!delivered.current){delivered.current=true;activation()}
    void SQLite.default.removeItem('cartmenu.pending-purchase').catch(()=>{})
    if(!flow.visit?.gate||entitlement||(__DEV__&&bypass))flow.visit?.finish()
    flow.close()
  }
  async function perform(restore=false){
    if(purchasing.current)return
    if(purchasesUnavailable){
      Alert.alert('Apple checkout unavailable',purchaseBuildMessage)
      return
    }
    if(!restore&&!simulation&&!chosen){
      if(!loading)Alert.alert('Price unavailable',priceError||'Apple hasn’t returned a price for this plan. Try loading prices again.')
      return
    }
    if(__DEV__&&simulation){
      if(simulation.outcome==='active'){flow.setScenario({...simulation,active:true});accept(restore?'Purchases restored.':'Pro is active.',true);return}
      accept({pending:'Waiting for Apple to approve your purchase.',cancelled:'Purchase canceled.',failed:'The purchase couldn’t be completed.',expired:'This subscription has expired.'}[simulation.outcome])
      return
    }
    if(!user){
      const intent=restore?'restore':plan.id
      if(intent)await SQLite.default.setItem('cartmenu.pending-purchase',intent).catch(()=>{})
      setRestoring(restore);setRequiresSignIn(true);return
    }
    void SQLite.default.removeItem('cartmenu.pending-purchase').catch(()=>{})
    purchasing.current=true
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
    finally{purchasing.current=false;setBusy(false)}
  }
  const showAuth=requiresSignIn&&!user
  const incomplete=!simulation&&!loading&&!chosen
  const retry=()=>{setPriceError('');setLoading(true);setAttempt(old=>old+1)}
  function startAccount(){
    if(flow.visit?.signup)void SQLite.default.setItem('cartmenu.pending-purchase',plan.id??'membership').catch(()=>{})
    setRestoring(false);setRequiresSignIn(true)
  }
  return <SafeAreaView style={uiStyles.surface}>
    <BillingObserver user={user} enabled={!simulation} onStatus={accept}/>
    <KeyboardAvoidingView style={uiStyles.surface} enabled={showAuth} behavior="padding">
      <View style={styles.fixedHeader}>
        <View style={styles.header}><Wordmark/><Action label="Close" kind="text" onPress={()=>leave()}/></View>
        {!showAuth&&<Text accessibilityRole="header" style={styles.title}>Cart Menu Pro</Text>}
      </View>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.scroll}>
        {showAuth?<AuthForm mode={!restoring&&flow.visit?.signup?'signup':'signin'} enabled={!!cloud} done={()=>setRequiresSignIn(false)} guest={()=>{void SQLite.default.removeItem('cartmenu.pending-purchase').catch(()=>{});setRequiresSignIn(false)}} backLabel="Back to subscription"/>:<>
          {entitlement?<View style={styles.notice}><Text style={typography.label}>Your subscription is active</Text></View>:<>
            <View accessibilityRole="radiogroup" accessibilityLabel="Billing period" style={styles.plans}>
              {subscriptionPlans.map(option=>{
                const product=products.find(item=>item.id===option.id)
                const isSelected=selected===option.key
                const description=option.key==='monthly'?'Billed one month at a time.':'Billed once for a full year.'
                const pricePending=!simulation&&!purchasesUnavailable&&loading&&!product
                const preview=__DEV__&&!product&&!pricePending
                const price=product?localizedCharge(product,option.interval):preview?
                  (option.key==='monthly'?'$14.99 per month':'$179.88 per year'):'Price unavailable'
                return <Pressable key={option.key} accessibilityRole="radio" accessibilityState={{checked:isSelected,disabled:busy}}
                  accessibilityLabel={option.name+', '+(pricePending?'loading price':price+(preview?' preview price':''))+'. '+description}
                  disabled={busy} onPress={()=>{setSelected(option.key);setRestoring(false);setStatus('')}}
                  style={({pressed})=>[styles.offer,isSelected&&styles.selected,pressed&&styles.pressed]}>
                  <View style={[styles.radio,isSelected&&styles.radioSelected]} importantForAccessibility="no">
                    {isSelected&&<View style={styles.dot}/>}
                  </View>
                  <View style={styles.offerCopy}>
                    <Text style={[styles.offerName,isSelected&&styles.light]}>{option.name}</Text>
                    {pricePending?<Skeleton label="Loading App Store price" compact/>:
                      <Text style={[styles.offerPrice,isSelected&&styles.light]}>{price}{preview?' · Preview':''}</Text>}
                    <Text style={[styles.offerDetail,isSelected&&styles.light]}>{description}</Text>
                  </View>
                </Pressable>
              })}
            </View>
            {!purchasesUnavailable&&incomplete&&<Action label="Retry App Store prices" kind="text" onPress={retry}/>}
            <View style={styles.benefits}>
              <Text accessibilityRole="header" style={styles.benefitsTitle}>Included with both plans</Text>
              <Text style={typography.detail}>•  Scan cart photos and grocery screenshots</Text>
              <Text style={typography.detail}>•  Plan meals from the groceries you already have</Text>
              <Text style={typography.detail}>•  Save carts and come back to your meal plans</Text>
            </View>
          </>}
          {statusError&&!entitlement&&<>
            <Feedback error>Cart Menu couldn’t check your existing subscription.</Feedback>
            <Action kind="text" label="Retry subscription check" onPress={()=>{setStatusError(false);retryStatus(value=>value+1)}}/>
          </>}
          {!!status&&<Feedback>{status}</Feedback>}
          {entitlement&&<Action label="Manage subscription" kind="text" onPress={()=>void Linking.openURL('https://apps.apple.com/account/subscriptions')}/>}
          {!entitlement&&!user&&<Action label={flow.visit?.signup?'Create account':'Sign in'} kind="text" onPress={startAccount}/>}
        </>}
      </ScrollView>
      {!showAuth&&<>
        <View style={styles.checkout}>
        {entitlement?<Action label="Continue" kind="primary" onPress={()=>leave()}/>:<Action label={busy?'Please wait…':user&&restoring?'Continue restoring':`Continue with ${plan.name.toLowerCase()}`} kind="primary" disabled={busy||(!simulation&&!purchasesUnavailable&&loading&&!chosen&&!(user&&restoring))} onPress={()=>void perform(!!user&&restoring)}/>}
        {__DEV__&&!entitlement&&<Action label="Demo bypass" kind="text" onPress={()=>{flow.bypass();leave(true)}}/>}
        </View>
        <View style={styles.bottomFooter}>
          <Text style={styles.disclosure}>Renews automatically. Cancel in Apple Account settings.</Text>
          <View style={styles.links}>
            <Action label="Restore purchases" kind="text" disabled={busy} onPress={()=>void perform(true)}/>
            <Action label="Privacy" kind="text" onPress={()=>router.push('/privacy')}/>
            <Action label="Terms" kind="text" onPress={()=>router.push('/terms')}/>
          </View>
        </View>
      </>}
    </KeyboardAvoidingView>
  </SafeAreaView>
}
const styles=StyleSheet.create({
  header:{minHeight:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:spacing.sm},
  fixedHeader:{paddingHorizontal:24,paddingBottom:8,backgroundColor:palette.paper,gap:spacing.sm},
  title:{...typography.title,fontSize:32},
  scroll:{...uiStyles.content,gap:spacing.md,paddingTop:8},
  plans:{gap:spacing.sm},
  offer:{padding:spacing.lg,minHeight:86,flexDirection:'row',alignItems:'center',gap:spacing.md,borderRadius:pillRadius,borderWidth:1,borderColor:palette.line,backgroundColor:palette.white},
  selected:{backgroundColor:'#121212',borderColor:'#121212'},
  pressed:{opacity:.75},
  radio:{width:20,height:20,borderRadius:10,borderWidth:1,borderColor:palette.muted,alignItems:'center',justifyContent:'center'},
  radioSelected:{borderColor:palette.white},dot:{width:8,height:8,borderRadius:4,backgroundColor:palette.white},
  offerCopy:{flex:1,gap:2},
  offerName:{...typography.heading,fontSize:20},offerPrice:typography.label,
  offerDetail:typography.detail,
  light:{color:palette.white},
  benefits:{borderTopWidth:StyleSheet.hairlineWidth,borderColor:palette.line,paddingTop:spacing.md,gap:spacing.sm},
  benefitsTitle:typography.label,
  notice:{padding:spacing.md,backgroundColor:palette.sage,borderRadius:12,gap:spacing.xs},
  checkout:{paddingHorizontal:24,paddingTop:spacing.sm,backgroundColor:palette.paper},
  bottomFooter:{paddingHorizontal:12,paddingTop:spacing.sm,borderTopWidth:StyleSheet.hairlineWidth,borderColor:palette.line,backgroundColor:palette.paper},
  disclosure:{...typography.detail,textAlign:'center'},
  links:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center'},
})
