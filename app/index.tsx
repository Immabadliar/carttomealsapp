import type {User} from '@supabase/supabase-js'
import {useEffect,useRef,useState} from 'react'
import {
  AccessibilityInfo, ActionSheetIOS, Alert, AppState, Image, KeyboardAvoidingView, Linking, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native'
import {router,useIsFocused} from 'expo-router'
import {SafeAreaView} from 'react-native-safe-area-context'
import {useFonts} from 'expo-font'
import * as Picker from 'expo-image-picker'
import * as Crypto from 'expo-crypto'
import * as SQLite from 'expo-sqlite/kv-store'
import {File,Paths} from 'expo-file-system'
import {requireOptionalNativeModule} from 'expo-modules-core'
import {catalog,fixture} from '../supabase/functions/_shared/catalog'
import {
  allocation,alternatives,canonical,generate,inventory,remaining,shortages,subtract,
} from '../supabase/functions/_shared/planner'
import type {Item,Scope,Stock} from '../supabase/functions/_shared/planner'
import {appleLogin,cloud,invoke} from '../core/cloud'
import type {PlanAction} from '../core/cloud'
import {developerEnabled,useProSession} from '../core/pro-session'
import type {PurchaseOutcome} from '../core/pro-session'
import {Action,BottomTabs,Footer,Feedback,Skeleton,OrDivider,Row,Section,Wordmark,palette,typography,uiStyles} from '../core/ui'
import type {Plan} from '../core/model'
import {emptyWorkspace as initial,entryScreen,readWorkspace} from '../core/workspace'
import type {Workspace as State} from '../core/workspace'
import {statusForAccount} from '../core/billing'
import {finishSignupOnboarding,hasSignupOnboarding,rememberSignup} from '../core/onboarding'
import {appleSubscriptions} from '../core/legal'
import {AppleContinue,AuthForm} from '../core/auth-form'
import {mergeRecognized,recognizeItems} from '../core/recognition'
import type {VisualObservation} from '../core/recognition'

const storage = SQLite.default
const cartPhoto=require('../assets/shopping-cart.jpg')
const vision = requireOptionalNativeModule<{crop?:(uri:string,x:number,y:number,w:number,h:number)=>Promise<string>;scan?:(uri:string)=>Promise<{text:string;visual:VisualObservation[];hash:string}>;recognize?:(uri:string)=>Promise<string>}>('CartVision')
const exampleMeals=generate(inventory(fixture),catalog,2,'dinner')
const color=palette
const scopeName = (scope:Scope) => ({dinner:'Dinners',lunch:'Lunches',breakfast:'Breakfasts',all:'Meals'})[scope]
type Screen = 'welcome'|'onboarding'|'example'|'capture'|'review'|'results'|'meal'|'saved'|'settings'|'auth'|'account'|'support'|'developer'|'demo-controls'
function Button({label,action,selected,disabled,primary=false}:{label:string;action:()=>void;selected?:boolean;disabled?:boolean;primary?:boolean}) {
  return <Action label={label} onPress={action} kind={selected!==undefined?'choice':primary?'primary':'secondary'} selected={selected} disabled={disabled}/>
}
function Title({children}:{children:string}) {return <Text accessibilityRole="header" style={styles.title}>{children}</Text>}
function Copy({children}:{children:string}) {return <Text style={styles.copy}>{children}</Text>}
function Field({label,value,change,numeric=false,multiline=false}:{label:string;value:string;change:(s:string)=>void;numeric?:boolean;multiline?:boolean}) {
  return <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={color.muted} value={value} onChangeText={change}
    keyboardType={numeric?'decimal-pad':'default'} multiline={multiline} style={[styles.input,multiline&&styles.multiline]} />
}
function numeric(text:string) {return Number(text.replace(',','.'))}
function QuantityField({label,value,change}:{label:string;value:number;change:(value:number)=>void}) {
  const [draft,setDraft] = useState({value,text:Number.isFinite(value)?String(value):''})
  const text=Object.is(value,draft.value)?draft.text:Number.isFinite(value)?String(value):''
  return <Field label={label} value={text} numeric change={entry=>{
    const quantity=numeric(entry)
    setDraft({value:quantity,text:entry});change(quantity)
  }}/>
}
function stockLines(stock:Stock) {
  return Object.entries(stock).filter(([,amount])=>amount>0).map(([key,amount]) => {
    const [name,unit]=key.split(':')
    return `${amount/1000}${unit==='each'?'':' '+unit} ${name}`
  }).join(' · ')
}
function cleanup(uris:string[]) {
  for (const uri of uris) {
    try {
      const file = new File(uri)
      if (file.exists && (file.uri.startsWith(Paths.cache.uri) ||
      (file.uri.startsWith(Paths.document.uri) && file.name.startsWith('cartmenu-draft-')))) file.delete()
    } catch {}
  }
}
export default function CartMenu() {
  const flow=useProSession()
  const demo=__DEV__&&flow.bypassed
  const [entitlement,setEntitlement]=useState<{user:string;state:'active'|'locked'|'error'}|null>(null)
  const [entitlementAttempt,retryEntitlement]=useState(0)
  const promptedUser=useRef<string|null>(null)
  const focused=useIsFocused()
  const [fontReady] = useFonts({MaterialSymbolsRounded:require('../assets/MaterialSymbolsRounded.ttf')})
  const [user,setUser] = useState<string|null>(null)
  const sessionUser=useRef<User|null>(null)
  const [authReady,setAuthReady]=useState(!cloud)
  const [workspaceError,setWorkspaceError]=useState(false)
  const [workspaceAttempt,retryWorkspace]=useState(0)
  const [state,setState] = useState<State>(initial)
  const [loaded,setLoaded] = useState('')
  const [screen,setScreen] = useState<Screen>('welcome')
  const [message,setMessage] = useState('')
  const [busy,setBusy] = useState(false)
  const [items,setItems] = useState<Item[]>([])
  const [portionsError,setPortionsError] = useState('')
  const [removed,setRemoved] = useState<Item|null>(null)
  const [images,setImages] = useState<string[]>([])
  const queued=state.draft?.photos??[]
  const extending=state.draft?.cartId??null
  function setQueued(change:string[]|((previous:string[])=>string[])){
    setState(old=>{
      const photos=typeof change==='function'?change(old.draft?.photos??[]):change
      const cartId=old.draft?.cartId
      return {...old,draft:photos.length||cartId?{photos,cartId}:undefined}
    })
  }
  function setExtending(cartId:string|null){
    setState(old=>({...old,draft:cartId||old.draft?.photos.length?{photos:old.draft?.photos??[],cartId:cartId??undefined}:undefined}))
  }
  const [authMode,setAuthMode]=useState<'signin'|'signup'>('signin')
  const [accountBack,setAccountBack] = useState<Screen>('welcome')
  const [exampleIndex,setExampleIndex] = useState(-1)
  const [focusUncertain,setFocusUncertain]=useState<string|null>(null)
  const [uncertainImages,setUncertainImages] = useState<Record<string,string>>({})
  const scanInProgress=useRef(false)
  const workspaceEpoch=useRef(0)
  const scanHashes=useRef(new Set<string>())
  const [indexed,indexMeal] = useState(0)
  const [portions,setPortions] = useState('')
  const [swap,setSwap] = useState<string|null>(null)
  const scanCrops=useRef<string[]>([])
  const [savedName,setSavedName]=useState<string|null>(null)
  const [avoid,setAvoid] = useState('')
  const [rename,setRename] = useState('')
  const [editCart,setEditCart] = useState(false)
  const syncLock = useRef(false)
  const currentSession = useRef<string|null>(null)
  const paid=!!user&&entitlement?.user===user&&entitlement.state==='active'
  const storageKey = __DEV__&&demo ? 'cartmenu.demo.guest' : `cartmenu.${user??'guest'}`
  const current = state.plans.find(plan=>plan.id===state.active)
  const meal = current?.meals[indexed]
  const recipe = catalog.find(r=>r.id===meal?.recipeId)
  const stock = inventory([...(current?.items??[]),...(current?.staples??[])])
  function go(destination:Screen) {
    if(!developerEnabled&&(destination==='developer'||destination==='demo-controls'))return
    setScreen(destination)
  }
  const setNotice = (notice:string) => {
    setMessage(notice)
    if (notice) AccessibilityInfo.announceForAccessibility(notice)
  }
  useEffect(()=>{
    if (!cloud) return
    const sub = cloud.auth.onAuthStateChange((_event,session)=>{
      sessionUser.current=session?.user??null
      const next=sessionUser.current?.id??null
      if(currentSession.current!==next){
        promptedUser.current=null
        setEntitlement(null)
      }
      currentSession.current=next
      setUser(next);setAuthReady(true)
    })
    return ()=>sub.data.subscription.unsubscribe()
  },[])
  useEffect(()=>{
    if(!authReady)return
    workspaceEpoch.current++
    const account=!demo&&sessionUser.current?.id===user?sessionUser.current:null
    let alive = true
    void storage.getItem(storageKey).then(async raw=>{
      if (!alive) return
      const next=readWorkspace(raw)
      if(next.draft){
        next.draft.photos=next.draft.photos.filter(uri=>{
          try{
            const file=new File(uri)
            return file.exists&&file.name.startsWith('cartmenu-draft-')&&
              (file.uri.startsWith(Paths.document.uri)||file.uri.startsWith(Paths.cache.uri))
          }catch{return false}
        })
      }
      const accountAge=account?Date.now()-Date.parse(account.created_at):Infinity
      const newAppleAccount=account?.app_metadata.provider==='apple'&&accountAge>=0&&accountAge<5*60_000
      if(!next.onboarded&&newAppleAccount&&account?.email)await rememberSignup(account.email).catch(()=>{})
      const needsOnboarding=!next.onboarded&&(newAppleAccount||await hasSignupOnboarding(account?.email).catch(()=>false))
      if(!alive)return
      setImages([]);setItems([]);setUncertainImages({});setFocusUncertain(null);scanHashes.current.clear()
      setState(next)
      setScreen(entryScreen(next,!!user||demo,needsOnboarding))
      setWorkspaceError(false)
      setLoaded(storageKey)
    }).catch(()=>{if(alive)setWorkspaceError(true)})
    return ()=>{alive=false}
  },[storageKey,user,demo,authReady,workspaceAttempt])
  useEffect(()=>{
    if(demo||!user||!focused)return
    let alive=true
    let check=0
    const verify=()=>{
      const attempt=++check
      void statusForAccount(user).then(status=>{
        if(alive&&attempt===check)setEntitlement({user,state:status.active?'active':'locked'})
      },()=>{if(alive&&attempt===check)setEntitlement({user,state:'error'})})
    }
    verify()
    const sub=AppState.addEventListener('change',next=>{if(next==='active')verify()})
    return()=>{alive=false;sub.remove()}
  },[demo,user,focused,entitlementAttempt])
  useEffect(()=>{
    if(demo||!user||!focused||screen!=='capture'||loaded!==storageKey||entitlement?.user!==user||entitlement.state==='active'||promptedUser.current===user)return
    let alive=true
    void storage.getItem('cartmenu.pending-purchase').catch(()=>null).then(intent=>{
      if(!alive||currentSession.current!==user)return
      promptedUser.current=user
      flow.open({intent,gate:true,finish:finishMemberEntry,activation:()=>{if(currentSession.current===user)setEntitlement({user,state:'active'})}})
    }).catch(()=>{})
    return()=>{alive=false}
    // Only one automatic paywall per signed-in session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[demo,user,focused,screen,loaded,storageKey,entitlement])
  useEffect(()=>{
    if(loaded===storageKey) void storage.setItem(storageKey,JSON.stringify(state)).catch(()=>setNotice('Could not persist changes on this iPhone.'))
  },[loaded,state,storageKey])
  useEffect(()=>{
    if(!user||!paid||demo||loaded!==storageKey)return
    let alive=true
    void (async()=>{
      const id=await storage.getItem('cartmenu.pending-import')
      if(!id||!alive)return
      const raw=await storage.getItem('cartmenu.guest')
      const plan=(raw?JSON.parse(raw) as State:initial).plans.find(entry=>entry.id===id)
      if(!plan||!alive)return
      await storage.removeItem('cartmenu.pending-import')
      if(!alive)return
      Alert.alert('Transfer your guest plan?',plan.name,[
        {text:'Later',style:'cancel'},
        {text:'Transfer',onPress:()=>{
          if(currentSession.current!==user)return
          setState(old=>({...old,active:plan.id,plans:[{...plan,cloud:true,version:1},...old.plans.filter(item=>item.id!==plan.id)]}))
          enqueue(plan,{action:'save',plan})
        }},
      ])
    })().catch(()=>setNotice('Could not reopen your guest plan.'))
    return()=>{alive=false}
    // The pending action is read only after the signed-in cache loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[user,loaded,storageKey,paid,demo])
  useEffect(()=>{
    if (!user || !paid || demo || loaded!==storageKey) return
    void sync()
    const sub = AppState.addEventListener('change',next=>{if(next==='active')void sync()})
    const retry = setInterval(()=>{if(state.queue.length&&AppState.currentState==='active')void sync()},30000)
    return ()=>{sub.remove();clearInterval(retry)}
    // sync reads the queue for the current user and is rebound whenever it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[user,loaded,storageKey,state.queue,paid,demo])
  useEffect(()=>{
    try {
      for (const entry of Paths.cache.list()) {
        if (entry instanceof File && entry.name.startsWith('cartmenu-capture-')) entry.delete()
      }
    } catch {}
  },[])

  async function sync() {
    if (!user || syncLock.current) return
    syncLock.current = true
    try {
      for (const action of state.queue) {
        if(currentSession.current!==user)return
        const result = await invoke<Plan|{deleted:true}>('plans',action,user)
        if(currentSession.current!==user)return
        if(action.action==='save'){
          const guest=await storage.getItem('cartmenu.guest')
          if(guest){
            const previous=JSON.parse(guest) as State
            if(previous.plans.some(plan=>plan.id===action.id)){
              await storage.setItem('cartmenu.guest',JSON.stringify({...previous,active:previous.active===action.id?undefined:previous.active,plans:previous.plans.filter(plan=>plan.id!==action.id)}))
            }
          }
        }
        if(currentSession.current!==user)return
        setState(old=>{
          const queue = old.queue.filter(item=>item.requestId!==action.requestId)
          const newer = queue.some(item=>item.id===action.id)
          if (newer) return {...old,queue}
          const plans = old.plans.filter(item=>item.id!==action.id)
          return {...old,queue,plans:'deleted' in result?plans:[result,...plans]}
        })
      }
      const remote = await invoke<Plan[]>('plans',{action:'list'},user)
      if(currentSession.current!==user)return
      setState(old=>{
        const pending = new Set(old.queue.map(action=>action.id))
        return {...old,plans:[...old.plans.filter(plan=>pending.has(plan.id)||(!plan.cloud&&!remote.some(item=>item.id===plan.id))),...remote.filter(plan=>!pending.has(plan.id))]}
      })
    } catch (error) {
      setNotice(error instanceof Error?error.message:'Unable to sync.')
    } finally {syncLock.current=false}
  }
  function enqueue(plan:Plan,action:PlanAction) {
    if (!user||demo) return
    const request = {...action,id:plan.id,version:plan.version,requestId:Crypto.randomUUID()}
    setState(old=>({...old,queue:[...old.queue,request]}))
  }
  function saveLocal(plan:Plan, cloudAction?:PlanAction) {
    const updated = cloudAction&&plan.cloud?{...plan,version:plan.version+1}:plan
    setState(old=>({...old,active:plan.id,plans:[updated,...old.plans.filter(entry=>entry.id!==plan.id)]}))
    if (cloudAction&&plan.cloud) enqueue(plan,cloudAction)
  }
  function leaveCapture(next:Screen) {
    cleanup([...images,...scanCrops.current])
    scanCrops.current=[]
    setImages([])
    setFocusUncertain(null)
    setUncertainImages({})
    scanHashes.current.clear()
    setRemoved(null)
    go(next)
  }
  function beginScan() {
    cleanup([...images,...queued,...scanCrops.current])
    setQueued([])
    setExtending(null)
    scanCrops.current=[]
    setImages([])
    setItems([])
    setFocusUncertain(null)
    setUncertainImages({})
    scanHashes.current.clear()
    setNotice('')
    setEditCart(false)
    go('capture')
  }
  function finishMemberEntry(){
    setState(old=>({...old,onboarded:true}))
    go('capture')
  }
  function openPro(gate=false,signup=false){
    const account=currentSession.current
    flow.open({gate,signup,finish:gate?finishMemberEntry:()=>{},activation:gate&&account?()=>{
      if(currentSession.current===account)setEntitlement({user:account,state:'active'})
    }:undefined})
  }
  function buildPlan(detected:Item[]){
    const household=state.household
    const scope=state.scope
    const existing=extending?state.plans.find(plan=>plan.id===extending):undefined
    if(existing){
      const cooked=existing.meals.filter(meal=>meal.cooked)
      const left=remaining(inventory([...detected,...existing.staples]),cooked,catalog)
      saveLocal({...existing,items:detected,meals:[...cooked,...generate(left,catalog,existing.household,existing.scope,existing.excluded).slice(0,40-cooked.length)]},{action:'replace-cart',items:detected})
      setExtending(null);go('results');return
    }
    const meals=generate(inventory(detected),catalog,household,scope,state.excluded)
    saveLocal({id:Crypto.randomUUID(),name:'My cart',items:detected,household,scope,staples:[],version:0,excluded:state.excluded,meals})
    go('results')
    return meals
  }
  async function addPhotos(source:'camera'|'photos') {
    if(busy)return
    setBusy(true)
    setNotice('')
    try {
      let uris:string[]
      const capacity=8-queued.length
      if(capacity<1)return
      if(source==='camera'){
        const permission=await Picker.requestCameraPermissionsAsync()
        if(!permission.granted){setNotice('Camera access is off. Allow it in iPhone Settings or choose Photo Library.');return}
        const result=await Picker.launchCameraAsync({mediaTypes:['images'],quality:0.85})
        if(result.canceled)return
        uris=result.assets.map(asset=>asset.uri)
      }else{
        const result=await Picker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.85,allowsMultipleSelection:true,selectionLimit:capacity})
        if(result.canceled)return
        uris=result.assets.map(asset=>asset.uri)
      }
      const kept:string[]=[]
      for(const uri of uris){
        try{
          if(kept.length>=capacity)continue
          const file=new File(Paths.document,`cartmenu-draft-${Crypto.randomUUID()}.${new File(uri).extension.replace('.','')||'jpg'}`)
          new File(uri).copy(file)
          kept.push(file.uri)
        }catch{setNotice('Some photos couldn’t be added. You can try them again.')}
        finally{cleanup([uri])}
      }
      if(kept.length)setQueued(old=>[...old,...kept].slice(0,8))
    }catch{setNotice('Couldn’t open photos. Try again.')}
    finally{setBusy(false)}
  }
  function choosePhotoSource(){
    if(busy||queued.length>=8)return
    ActionSheetIOS.showActionSheetWithOptions({title:'Add photos',options:['Take photo','Photo library','Cancel'],cancelButtonIndex:2},choice=>{
      if(choice===0)void addPhotos('camera')
      if(choice===1)void addPhotos('photos')
    })
  }
  function extendCart(){
    if(!current)return
    if(extending!==current.id&&queued.length){setNotice('Finish or clear your current photo draft before adding photos to another cart.');return}
    setExtending(current.id)
    setItems(current.items)
    setFocusUncertain(null)
    go('capture')
  }
  async function analyze(){
    if(scanInProgress.current||busy||!queued.length||(!paid&&!demo))return
    scanInProgress.current=true
    const epoch=workspaceEpoch.current
    const sameWorkspace=()=>workspaceEpoch.current===epoch&&currentSession.current===user
    const hashes=new Set(scanHashes.current)
    const newCrops:string[]=[]
    const incoming:string[]=[]
    const uris=queued
    const append=!!extending||images.length>0
    setBusy(true);setNotice('')
    try{
      const sources:Record<string,string>={}
      let detected=append?[...(state.plans.find(plan=>plan.id===extending)?.items??items)]:[]
      let inspected=0
      for(const uri of uris){
        if(!sameWorkspace())return
        const copy=new File(Paths.cache,`cartmenu-capture-${Crypto.randomUUID()}.${new File(uri).extension.replace('.','')||'jpg'}`)
        try{
          new File(uri).copy(copy)
          const bytes=await copy.base64()
          const signature=await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,bytes)
          if(hashes.has(signature)){cleanup([copy.uri]);continue}
          const scan=vision?.scan?await vision.scan(copy.uri):vision?.recognize?{text:await vision.recognize(copy.uri),visual:[],hash:signature}:null
          if(!scan){cleanup([copy.uri]);continue}
          hashes.add(signature)
          inspected++
          incoming.push(copy.uri)
          const found=recognizeItems(scan.text,scan.visual)
          for(const item of found)if(item.uncertain){
            const name=canonical(item.name)
            const bounds=scan.visual.find(entry=>canonical(entry.name.replaceAll('_',' '))===name)?.bounds
            const crop=bounds&&vision?.crop?await vision.crop(copy.uri,...bounds).catch(()=>null):null
            if(crop)newCrops.push(crop)
            sources[name]=crop??copy.uri
          }
          detected=mergeRecognized(detected,found)
        }catch{cleanup([copy.uri])}
      }
      if(!sameWorkspace())return
      cleanup(uris)
      scanHashes.current=hashes
      scanCrops.current.push(...newCrops)
      setQueued([])
      if(!inspected){setNotice(vision?'No new photos were read. Try another angle or use a clear screenshot.':'Update Cart Menu to scan these images.');return}
      if(!append)cleanup(images)
      setImages(old=>append?[...old,...incoming]:incoming)
      setUncertainImages(old=>append?{...old,...sources}:sources)
      setItems(detected)
      const meals=generate(inventory(detected),catalog,state.household,state.scope,state.excluded)
      if(meals.length){buildPlan(detected);return}
      const consequential=detected.find(item=>item.uncertain&&generate(inventory(detected.map(entry=>entry===item?{...entry,uncertain:false}:entry)),catalog,state.household,state.scope,state.excluded).length>0)
      if(consequential){setFocusUncertain(canonical(consequential.name));go('review');return}
      if(detected.length){buildPlan(detected);return}
      setNotice('No groceries recognized. Try a closer photo of the groceries or a screenshot showing package sizes.')
    }catch{setNotice('Could not read those images. Try again or choose different photos.')}
    finally{
      if(!sameWorkspace())cleanup([...incoming,...newCrops])
      scanInProgress.current=false;setBusy(false)
    }
  }
  function changeHousehold(household:number){
    setState(old=>({...old,household}))
    if(!current||current.household===household)return
    const cooked=current.meals.filter(entry=>entry.cooked)
    const left=remaining(stock,cooked,catalog)
    const meals=[...cooked,...generate(left,catalog,household,current.scope,current.excluded).slice(0,40-cooked.length)]
    saveLocal({...current,household,meals},{action:'household',household})
  }
  function planCart() {
    if(items.length+state.staples.length>250){setNotice('Use up to 250 cart items and staples per plan.');return}
    if(!items.length){setNotice('There are no detected items to plan with. Try another photo.');return}
    if(items.some(item=>!item.name.trim()||item.name.includes(':')||!(item.count>0)||!(item.size>0)||!Number.isFinite(item.count*item.size)||item.count>10000||item.size>100000)) {
      setNotice('Give each item a name, positive count and positive pack size.');return
    }
    if(editCart&&current) {
      const preserved = current.meals.filter(item=>item.cooked)
      const left = remaining(inventory([...items,...current.staples]),preserved,catalog)
      if(shortages(left).length) {setNotice('The cart must still cover the meals you already cooked.');return}
      saveLocal({...current,items,meals:[...preserved,...generate(left,catalog,current.household,current.scope,current.excluded).slice(0,40-preserved.length)]},{action:'replace-cart',items})
    } else {
      const plan:Plan = {id:Crypto.randomUUID(),name:`${scopeName(state.scope)} for ${state.household}`,items,household:state.household,scope:state.scope,
        staples:[],excluded:state.excluded,version:0,meals:generate(inventory(items),catalog,state.household,state.scope,state.excluded)}
      saveLocal(plan)
    }
    setFocusUncertain(null)
    setNotice('')
    go('results')
  }
  function mergeItems(i:number,j:number) {
    setItems(old=>old.map((item,k)=>k===i?{...item,count:item.count+old[j].count}:item).filter((_,k)=>k!==j))
    setNotice('Matching packs combined.')
  }
  function patchItem(i:number,patch:Partial<Item>) {setItems(old=>old.map((item,j)=>i===j?{...item,...patch}:item))}
  function openMeal(i:number) {
    indexMeal(i);setSwap(null);setPortionsError('');setPortions(String(current?.meals[i]?.servings??''));setNotice('');go('meal')
  }
  function changeMeal(action:'cook'|'undo'|'portions'|'swap') {
    if(!current||!meal||!recipe)return
    const servings = numeric(portions)
    if(action==='portions'&&(!Number.isInteger(servings)||servings<1||servings>24)) {setNotice('Enter 1 to 24 servings.');return}
    const next = {...meal}
    if(action==='cook'||action==='undo')next.cooked=action==='cook'
    if(action==='portions')next.servings=servings
    if(action==='swap'&&swap)next.recipeId=swap
    const meals = current.meals.map((entry,i)=>i===indexed?next:entry)
    const missing = shortages(remaining(stock,meals,catalog))
    if(missing.length) {
      const warning='Short by '+missing.map(item=>`${item.amount}${item.unit==='each'?'':' '+item.unit} ${item.name==='egg'&&item.amount!==1?'eggs':item.name}`).join(', ')+'.'
      setPortionsError(warning);setNotice(warning)
      return
    }
    saveLocal({...current,meals},action==='portions'?{action,index:indexed,servings}:action==='swap'?{action,index:indexed,recipeId:next.recipeId}:{action,index:indexed})
    setSwap(null);setPortionsError('')
    setNotice(action==='cook'?'Meal marked cooked.':action==='undo'?'Cooking undone.':action==='swap'?'Meal swapped.':'Servings updated.')
  }
  function saveCartOnPhone(){
    if(!current)return
    saveLocal({...current,localSaved:true})
    setNotice('Cart saved on this iPhone.')
    go('saved')
  }
  function saveCloud() {
    if(!current)return
    if(__DEV__&&demo){
      const save=()=>{saveLocal({...current,localSaved:true});setNotice('Plan saved on this iPhone.')}
      if(flow.scenario?.active===false&&state.plans.some(plan=>plan.id!==current.id&&plan.localSaved)){
        flow.open({finish:()=>{},activation:save})
      }else save()
      return
    }
    if(!user){
      if(!demo)void storage.setItem('cartmenu.pending-import',current.id).catch(()=>setNotice('Could not queue your guest plan.'))
      openAccount('results')
      return
    }
    if(state.queue.some(action=>action.id===current.id&&action.action==='save')) {void sync();return}
    if(!current.cloud&&state.plans.some(plan=>plan.id!==current.id&&plan.cloud)){
      const desired=current,account=user
      void invoke<{active:boolean}>('billing-sync',{action:'status'},account).then(entitlement=>{
        if(currentSession.current!==account)return
        if(entitlement.active)queueCloudSave(desired)
        else flow.open({finish:()=>{},activation:()=>{if(currentSession.current===account)queueCloudSave(desired)}})
      }).catch(error=>setNotice(error.message))
      return
    }
    queueCloudSave(current)
  }
  function queueCloudSave(plan:Plan){
    saveLocal({...plan,cloud:true,version:1})
    enqueue(plan,{action:'save',plan})
  }
  function removePlan(plan:Plan) {
    Alert.alert('Delete saved plan?',plan.name,[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>{
      setState(old=>({...old,plans:old.plans.filter(item=>item.id!==plan.id),active:old.active===plan.id?undefined:old.active}))
      if(plan.cloud)enqueue(plan,{action:'delete'})
      go('saved')
    }}])
  }
  async function run(task:()=>Promise<unknown>) {
    if(busy)return
    setBusy(true);setNotice('')
    try {await task()} catch (error) {
      const reason = error as {code?:string;message?:string}
      if(reason.code!=='ERR_REQUEST_CANCELED')setNotice(reason.message??'Please try again.')
    } finally {setBusy(false)}
  }
  async function signOut(remove:boolean) {
    const response = remove ? await invoke<{manualAppleRevocation:boolean}>('account',{action:'delete'}) : null
    const result=await cloud?.auth.signOut({scope:'local'})
    if(result?.error)throw new Error('Couldn’t sign out. Check your connection and try again.')
    if(remove&&user){
      cleanup(queued)
      await storage.removeItem(storageKey)
    }
    currentSession.current=null;sessionUser.current=null;promptedUser.current=null
    setEntitlement(null);setUser(null);go('welcome')
    setMessage(remove?'Account deleted.':'Signed out.')
    await Promise.allSettled([storage.removeItem('cartmenu.pending-import'),storage.removeItem('cartmenu.pending-purchase')])
    if(response?.manualAppleRevocation)Alert.alert('Remove Apple sign-in access','You can remove Cart Menu under Settings → Apple Account → Sign in with Apple.',[{text:'Done'},{text:'Open Apple Account',onPress:()=>void Linking.openURL('https://account.apple.com/')}])
  }
  const available = current?.meals.filter(entry=>!entry.cooked)??[]
  const selectedSwap = catalog.find(entry=>entry.id===swap)
  const nav = ['capture','saved','settings'] as const
  const navIcons = {capture:'\ue145',saved:'\ue866',settings:'\ue8b8'}
  const back = (destination:Screen) => <Button label="‹ Back" action={()=>{setNotice('');go(destination)}} />
  function openAccount(from:Screen,mode:'signin'|'signup'='signin') {
    setNotice('')
    if(user&&from==='welcome'){go('capture');return}
    setAuthMode(mode);setAccountBack(from);go(user?'account':'auth')
  }
  const mealRows = (plan:Plan) => plan.meals.map((entry,i)=><Row key={i} title={catalog.find(recipe=>recipe.id===entry.recipeId)?.name??'Meal'} meta={entry.cooked?'Cooked':'Serves '+entry.servings} onPress={()=>openMeal(i)}/>)
  if(!authReady||loaded!==storageKey)return <SafeAreaView style={styles.root}><View style={styles.locked}>
    <Wordmark/>
    {workspaceError?<>
      <Feedback error>Cart Menu couldn’t open your saved workspace. Try again.</Feedback>
      <Action label="Retry opening Cart Menu" kind="primary" onPress={()=>{setWorkspaceError(false);retryWorkspace(value=>value+1)}}/>
    </>:<Skeleton label="Opening Cart Menu"/>}
  </View></SafeAreaView>
  if(!paid&&!demo&&screen!=='welcome'&&screen!=='auth'&&screen!=='account'&&screen!=='onboarding'&&screen!=='example')return <SafeAreaView style={styles.root}>
    <View style={styles.locked}><Wordmark/><Title>Cart Menu Pro</Title>
      {entitlement?.user!==user?<Skeleton label="Checking your subscription" compact/>:entitlement?.state==='error'?
        <Feedback error>Cart Menu couldn’t check your subscription. You can open the paywall or retry the check.</Feedback>:
        <Copy>Subscribe or restore a purchase to use Cart Menu.</Copy>}
      {user&&<Action label="View subscription" kind="primary" onPress={()=>{promptedUser.current=user;openPro(true)}}/>}
      {entitlement?.state==='error'&&<Action label="Retry subscription check" kind="text" onPress={()=>{setEntitlement(null);retryEntitlement(old=>old+1)}}/>}
      {__DEV__&&<Action label="Demo bypass" kind="text" onPress={flow.bypass}/>}
      <Action label={user?'Manage account':'Sign in'} kind="text" onPress={()=>openAccount(user?'capture':'welcome')}/>
    </View>
  </SafeAreaView>
  if(screen==='welcome')return <SafeAreaView style={styles.root}>
    <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.welcomeContent}>
      <View style={styles.welcome}>
        <View style={styles.welcomeBrand}><Wordmark hero/></View>
        <Title>Welcome to Cart Menu</Title>
        <View style={styles.welcomeActions}>
          <Action label="Create account" kind="primary" onPress={()=>openAccount('welcome','signup')}/>
          <Action label={user?'Continue to Cart Menu':'Sign in'} onPress={()=>openAccount('welcome')}/>
          <OrDivider/>
          <AppleContinue onPress={()=>void run(appleLogin)}/>
          {!!message&&<Text accessibilityLiveRegion="polite" style={styles.notice}>{message}</Text>}
        </View>
      </View>
      {__DEV__&&<Action label="Demo bypass" kind="text" onPress={flow.bypass}/>}
      <View style={styles.legalLinks}><Action label="Privacy" kind="text" onPress={()=>router.push('/privacy')}/><Action label="Terms" kind="text" onPress={()=>router.push('/terms')}/></View>
    </ScrollView>
  </SafeAreaView>
  return <SafeAreaView style={styles.root}>
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.masthead}>
          <Wordmark/>
          {screen==='capture'&&<Pressable accessibilityRole="button" onPress={()=>openAccount(screen)} style={styles.textAction}><Text style={styles.link}>{user?'Account':'Sign in'}</Text></Pressable>}
        </View>
        {screen==='onboarding'&&<>
          <Image accessibilityLabel="Groceries in a shopping cart" source={cartPhoto} style={[styles.hero,styles.onboardingPhoto]}/>
          <Title>Cook from what’s in your cart.</Title>
          <Copy>Add a photo and get meals planned around the groceries you already picked.</Copy>
          <Section title="How many people are eating?">
            <View style={styles.wrap}>{[1,2,3,4,5,6].map(number=><Action key={number} kind="choice" label={String(number)} selected={state.household===number} onPress={()=>setState(old=>({...old,household:number}))}/>)}</View>
            <Copy>You can change this for any cart.</Copy>
          </Section>
        </>}
        {screen==='example'&&<>
          {back('onboarding')}
          <View style={styles.cartContext}>
            <Image accessibilityLabel="The same shopping cart" source={cartPhoto} style={styles.exampleCart}/>
            <Copy>Tortillas, eggs, black beans, cheese and salsa.</Copy>
          </View>
          <Title>{`${exampleMeals.length} meals from one cart`}</Title>
          <Copy>This example plans dinner for two. Tap a meal to see which groceries it uses.</Copy>
          <Text style={styles.total}>{exampleMeals.reduce((sum,meal)=>sum+meal.servings,0)} servings total</Text>
          <Section>{exampleMeals.map((entry,i)=>{
            const recipe=catalog.find(candidate=>candidate.id===entry.recipeId)!
            return <View key={entry.recipeId}><Row title={recipe.name} meta={`Serves ${entry.servings}`} onPress={()=>setExampleIndex(exampleIndex===i?-1:i)}/>
              {exampleIndex===i&&<Text style={styles.ingredients}>{stockLines(allocation(recipe,entry.servings))}</Text>}
            </View>
          })}</Section>
        </>}
        {screen==='capture'&&<>
          <Title>{extending?'Add cart photos':'New cart'}</Title>
          {!queued.length&&<View style={styles.photoEmpty}>
            <Text accessibilityElementsHidden importantForAccessibility="no" style={[styles.glyph,styles.photoGlyph]}>{fontReady?'\ue410':''}</Text>
            <Text style={typography.heading}>Add cart photos</Text>
            <Text style={styles.photoCopy}>Take a picture of your cart or choose photos and grocery screenshots from your library.</Text>
          </View>}
          {!!images.length&&<ScrollView horizontal contentContainerStyle={styles.wrap}>{images.map(uri=><Image key={uri} source={{uri}} style={styles.thumb} accessibilityLabel="Captured cart image"/>)}</ScrollView>}
          {!!queued.length&&<Section title={queued.length+' photos ready'}>
            <ScrollView horizontal contentContainerStyle={styles.wrap}>{queued.map((uri,index)=><View key={uri}>
              <Image source={{uri}} style={styles.thumb} accessibilityLabel={'Photo '+(index+1)}/>
              <Action kind="text" label={'Remove '+(index+1)} disabled={busy} onPress={()=>{cleanup([uri]);setQueued(old=>old.filter(photo=>photo!==uri))}}/>
            </View>)}</ScrollView>
          </Section>}
          {busy&&<Copy>Working on your cart…</Copy>}
          {current&&!busy&&<Pressable accessibilityRole="button" onPress={()=>go('results')} style={styles.textAction}><Text style={styles.link}>Open last meal plan</Text></Pressable>}
        </>}
        {screen==='review'&&<>
          <Button label={editCart?'Cancel edits':'Cancel cart review'} action={()=>leaveCapture(editCart?'results':'capture')}/>
          <Title>{focusUncertain?`How much ${focusUncertain} is in the cart?`:'Review groceries'}</Title>
          <Copy>Detected groceries and quantities. Unconfirmed items stay out of the meal totals.</Copy>
          {!!images.length&&<ScrollView horizontal contentContainerStyle={styles.wrap}>{images.map(uri=><Image key={uri} source={{uri}} style={styles.thumb} accessibilityLabel="Source cart image"/>)}</ScrollView>}
          {!editCart&&!focusUncertain&&<Button label="Add more photos" disabled={busy} action={()=>{extendCart()}}/>}
          {items.map((item,i)=>{
            if(focusUncertain&&canonical(item.name)!==focusUncertain)return null
            const duplicate=items.findIndex((entry,j)=>j>i&&item.name.trim()&&canonical(item.name)===canonical(entry.name)&&entry.unit===item.unit&&entry.size===item.size&&!entry.uncertain&&!item.uncertain)
            return <View key={i} style={styles.card}>
            <Text style={styles.subheading}>{item.name}</Text>
            {item.uncertain&&<>{!focusUncertain&&<Copy>{`How much ${item.name} is in the cart?`}</Copy>}
              {!!uncertainImages[canonical(item.name)]&&<Image source={{uri:uncertainImages[canonical(item.name)]}} style={styles.thumb} accessibilityLabel={'Source photo for '+item.name}/>}</>}
            <Text style={styles.label}>Pack count</Text><QuantityField key={`count-${i}-${item.name}`} label="Pack count" value={item.count} change={count=>patchItem(i,{count})}/>
            <Text style={styles.label}>Amount per pack</Text><QuantityField key={`size-${i}-${item.name}`} label="Amount per pack" value={item.size} change={size=>patchItem(i,{size})}/>
            <View style={styles.wrap}>{(['each','g','ml'] as const).map(unit=><Button key={unit} label={unit} selected={item.unit===unit} action={()=>patchItem(i,{unit})}/>)}</View>
            <Button label={item.uncertain?'Confirm quantity':'Quantity confirmed'} selected={!item.uncertain} action={()=>patchItem(i,{uncertain:!item.uncertain})}/>
            {duplicate!==-1&&<Button label="Combine matching packs" action={()=>mergeItems(i,duplicate)}/>}
            <Button label={item.uncertain?'Leave out':'Remove item'} action={()=>{setRemoved(item);setItems(old=>old.filter((_,j)=>j!==i))}}/>
          </View>})}
          {removed&&<Button label="Undo removal" action={()=>{setItems(old=>[...old,removed]);setRemoved(null)}}/>}
          <Button label={editCart?'Update plan':'Find my meals'} action={planCart} primary/>
          {!editCart&&items.some(item=>item.uncertain)&&<Action kind="text" label="Use confirmed groceries only" onPress={()=>{setFocusUncertain(null);buildPlan(items.filter(item=>!item.uncertain))}}/>}
        </>}
        {screen==='results'&&current&&<>
          {back('saved')}
          <Title>{`${current.meals.length} ${current.meals.length===1?scopeName(current.scope).replace(/s$/,'').toLowerCase():scopeName(current.scope).toLowerCase()} for ${current.household} ${current.household===1?'person':'people'}`}</Title>
          <Text style={styles.total}>{current.meals.reduce((total,entry)=>total+entry.servings,0)} servings total</Text>
          {current.meals.length>0?<Section>{mealRows(current)}</Section>:<Copy>No complete meals from these groceries yet. Add another image or check what we recognized.</Copy>}
          {current.meals.some(entry=>entry.cooked)&&<Copy>{`${available.length} meals left · ${current.meals.length-available.length} cooked`}</Copy>}
          <View style={styles.wrap}><Action kind="choice" label="− Person" disabled={current.household<=1} onPress={()=>changeHousehold(current.household-1)}/>
            <Text accessibilityLiveRegion="polite" style={styles.people}>{current.household} {current.household===1?'person':'people'}</Text>
            <Action kind="choice" label="+ Person" disabled={current.household>=12} onPress={()=>changeHousehold(current.household+1)}/></View>
          {<Action kind="text" label="Add photos to this cart" onPress={()=>extendCart()} disabled={busy}/>}
          <Copy>{current.items.length+' groceries detected'}</Copy>
          {current.items.some(item=>item.uncertain)&&<Copy>{`${current.items.filter(item=>item.uncertain).length} unconfirmed items left out of this plan. Review the scan to include them.`}</Copy>}
          <Button label="Review groceries" action={()=>{setFocusUncertain(null);setItems(current.items);setEditCart(true);go('review')}}/>
          {paid&&!demo&&current.localSaved&&<Action kind="text" label={current.cloud?'Sync cart':'Sync to account'} onPress={()=>current.cloud?void sync():saveCloud()}/>}
        </>}
        {screen==='meal'&&current&&meal&&recipe&&<>
          {back('results')}<Title>{recipe.name}</Title>
          <Copy>{`${meal.servings} servings · ${recipe.minutes} min`}</Copy>
          <Text accessibilityRole="header" style={styles.subheading}>Ingredients reserved</Text><Copy>{stockLines(allocation(recipe,meal.servings))}</Copy>
          <Text accessibilityRole="header" style={styles.subheading}>How to make it</Text>
          {recipe.steps.map((step,i)=><Copy key={step}>{`${i+1}. ${step}`}</Copy>)}
          {!meal.cooked&&<>
            <Field label="Servings" value={portions} change={setPortions} numeric/>
            <Button label="Update servings" action={()=>changeMeal('portions')}/>
            {!!portionsError&&<Text style={styles.notice}>{portionsError}</Text>}
            <Text accessibilityRole="header" style={styles.subheading}>Alternatives</Text>
            {alternatives(stock,current.meals,indexed,catalog).filter(r=>(current.scope==='all'||r.scope===current.scope)&&!r.ingredients.some(item=>current.excluded?.includes(canonical(item.name)))).map(r=><Button key={r.id} label={r.name} selected={swap===r.id} action={()=>setSwap(r.id)}/>)}
            {selectedSwap&&<View style={styles.card}>
              <Copy>{`${selectedSwap.name} uses ${stockLines(allocation(selectedSwap,meal.servings))}. Your plan still has ${current.meals.length} meals.`}</Copy>
              <Copy>{'Left after this swap and the rest of the plan · '+(stockLines(subtract(remaining(stock,current.meals.filter((_,i)=>i!==indexed),catalog),allocation(selectedSwap,meal.servings)))||'Every confirmed item is reserved.')}</Copy>
              <Button label="Confirm swap" action={()=>changeMeal('swap')} primary/>
              <Button label="Cancel swap preview" action={()=>setSwap(null)}/>
            </View>}
          </>}
        </>}
        {screen==='saved'&&<><Title>Saved carts</Title><Action label={queued.length?'Resume draft':'New cart'} kind="primary" onPress={()=>queued.length?go('capture'):beginScan()}/>
          {!state.plans.length&&<Copy>Start a new cart, add photos, then analyze and save it here.</Copy>}
          <Section>{state.plans.map(plan=><View key={plan.id}>
            <Row title={plan.name} detail={`${plan.meals.filter(entry=>!entry.cooked).length} meals left`} meta={state.queue.some(action=>action.id===plan.id)?'Sync pending':plan.cloud?'Synced':plan.localSaved?'On this iPhone':'Draft'} onPress={()=>{setState(old=>({...old,active:plan.id}));go('results')}}/>
            {state.active===plan.id&&<View style={styles.manage}>
              {savedName===plan.id?<><Field label="Plan name" value={rename} change={setRename}/><Action kind="text" label="Save name" disabled={!rename.trim()||rename.length>100||rename.includes(':')} onPress={()=>{saveLocal({...plan,name:rename.trim()},{action:'rename',name:rename.trim()});setSavedName(null)}}/></>:
                <Action kind="text" label="Rename plan" onPress={()=>{setRename(plan.name);setSavedName(plan.id)}}/>}
              <Action kind="danger" label="Delete plan" onPress={()=>removePlan(plan)}/>
            </View>}
          </View>)}</Section>
          {user&&!demo&&<><Button label="Refresh cloud carts" action={()=>void sync()}/>{!!state.queue.length&&<Button label="Discard pending cloud changes" action={()=>Alert.alert('Discard unsynced edits?','The next refresh will load the cloud version.',[{text:'Cancel'},{text:'Discard',style:'destructive',onPress:()=>setState(old=>({...old,queue:[],plans:old.plans.filter(plan=>!old.queue.some(action=>action.id===plan.id&&plan.cloud))}))}])}/>}</>}
        </>}
        {screen==='settings'&&<><Title>Settings</Title>
          <Section>
            {!demo&&<Row menu title="Account" meta={user?'Signed in':undefined} onPress={()=>openAccount('settings')}/>}
            {!demo&&<Row menu title="Subscription" meta={paid?'Active':undefined} onPress={()=>openPro()}/>}
            {__DEV__&&demo&&<Row menu title="Exit demo" onPress={flow.exitDemo}/>}
          </Section>
          <Section title="Meal preferences">
            <Field label="Ingredients to avoid" value={avoid} change={setAvoid}/>
            <Action kind="text" label="Save preferences" onPress={()=>{setState(old=>({...old,excluded:avoid.split(',').map(canonical).filter(name=>name.length>0&&name.length<=100&&!name.includes(':')).slice(0,20)}));setNotice('Saved for new plans.')}}/>
          </Section>
          <Section>
            <Row menu title="Privacy Policy" onPress={()=>router.push('/privacy')}/>
            <Row menu title="Terms of Use" onPress={()=>router.push('/terms')}/>
            <Row menu title="Support" onPress={()=>go('support')}/>
          </Section>
          {__DEV__&&developerEnabled&&<Row menu title="Developer" onPress={()=>go('developer')}/>}
        </>}
        {screen==='support'&&<>{back('settings')}<Title>Support</Title>
          <Section>
            {process.env.EXPO_PUBLIC_SUPPORT_EMAIL?<Row menu title="Email Cart Menu support" onPress={()=>void Linking.openURL('mailto:'+process.env.EXPO_PUBLIC_SUPPORT_EMAIL)}/>:<Row menu title="Find support through the App Store" onPress={()=>void Linking.openURL('https://support.apple.com/102435')}/>}
            <Row menu title="Get help with an Apple purchase" onPress={()=>void Linking.openURL('https://reportaproblem.apple.com/')}/>
            <Row menu title="Manage Apple subscription" onPress={()=>void Linking.openURL(appleSubscriptions)}/>
          </Section>
        </>}
        {__DEV__&&developerEnabled&&screen==='developer'&&<>{back('settings')}<Title>Developer</Title>
          <Row menu title="Demo controls" onPress={()=>go('demo-controls')}/>
        </>}
        {__DEV__&&developerEnabled&&screen==='demo-controls'&&<>{back('developer')}<Title>Demo controls</Title>
          <Copy>These settings apply to this development session only. Purchase scenarios use sample prices and never contact Apple or change a server entitlement.</Copy>
          <Section title="Cart and onboarding">
            <Row menu title="Load sample cart" onPress={()=>{beginScan();setItems(fixture);buildPlan(fixture)}}/>
            <Row menu title="Replay onboarding" onPress={()=>{setNotice('');go('onboarding')}}/>
            <Row menu title="Show the cart example" onPress={()=>{setExampleIndex(-1);go('example')}}/>
            <Row menu title="Open paywall" onPress={()=>openPro()}/>
          </Section>
          <Section title="Access">
            <Button label="Free" selected={flow.scenario?.active===false} action={()=>flow.setScenario({active:false,outcome:'active'})}/>
            <Button label="Pro" selected={flow.scenario?.active===true} action={()=>flow.setScenario({active:true,outcome:'active'})}/>
            <Button label="Use App Store behavior" action={()=>flow.setScenario(null)}/>
          </Section>
          <Section title="Purchase outcome">
            {(['active','pending','cancelled','failed','expired'] as PurchaseOutcome[]).map(outcome=><Row menu key={outcome} title={outcome==='active'?'Successful':outcome[0].toUpperCase()+outcome.slice(1)} onPress={()=>{flow.setScenario({active:false,outcome});openPro()}}/>)}
          </Section>
          <Action label="Reset local test data" kind="danger" onPress={()=>Alert.alert('Reset local test data?','This removes the plans in this development workspace.',[{text:'Cancel',style:'cancel'},{text:'Reset',style:'destructive',onPress:()=>{beginScan();flow.setScenario(null);setState(initial);go('welcome')}}])}/>
        </>}
        {screen==='auth'&&<>
          {user?<><Skeleton label="Opening your account"/><Action label="Continue to Cart Menu" kind="primary" onPress={()=>go('capture')}/></>:
            <AuthForm mode={authMode} enabled={!!cloud} guest={()=>go(accountBack)}/>}
        </>}
        {screen==='account'&&user&&<>{back(accountBack)}
          <Title>Your account</Title><Copy>Signed in. Cloud plans sync when connected.</Copy>
          <Action label="Continue to Cart Menu" kind="primary" disabled={busy} onPress={()=>{setNotice('');go('capture')}}/>
          <Action label="Sign out" kind="secondary" onPress={()=>void run(()=>signOut(false))} disabled={busy}/>
          <Action label="Delete account" kind="danger" disabled={busy} onPress={()=>Alert.alert('Delete account?','This removes your cloud plans.',[{text:'Cancel',style:'cancel'},{text:'Delete account',style:'destructive',onPress:()=>void run(()=>signOut(true))}])}/>
        </>}
        {!!message&&<Text accessibilityLiveRegion="polite" style={styles.notice}>{message}</Text>}
        {screen==='results'&&message.startsWith('Free cloud plan limit')&&<Action kind="text" label="View Pro plans" onPress={()=>flow.open({finish:()=>{},activation:()=>void sync()})}/>}
        {state.queue.length>0&&<Copy>{`${state.queue.length} unsynced cloud ${state.queue.length===1?'change':'changes'}`}</Copy>}
      </ScrollView>
      {screen==='capture'&&<Footer>
        {!!queued.length&&<Action label={busy?'Analyzing photos…':'Analyze cart'} kind="primary" disabled={busy} onPress={()=>void analyze()}/>}
        <Action label={queued.length?'Add more photos':'Add photos'} kind={queued.length?'secondary':'primary'} onPress={choosePhotoSource} disabled={busy||queued.length>=8}/>
      </Footer>}
      {nav.some(destination=>destination===screen)&&<BottomTabs items={nav.map(key=>({key,label:key==='capture'?'New cart':key==='saved'?'Carts':'Settings',glyph:fontReady?navIcons[key]:''}))} active={screen as typeof nav[number]} onSelect={destination=>{if(destination===screen||busy)return;setNotice('');leaveCapture(destination)}}/>}
      {screen==='onboarding'&&<Footer><Action label="See an example" kind="primary" onPress={()=>{setExampleIndex(-1);go('example')}}/></Footer>}
      {screen==='example'&&<Footer><Action label="Continue to subscription" kind="primary" onPress={()=>{
        if(user&&promptedUser.current===user&&!state.onboarded)return
        const onboarded={...state,onboarded:true}
        setState(onboarded)
        if(user)promptedUser.current=user
        void storage.setItem(storageKey,JSON.stringify(onboarded))
          .then(()=>finishSignupOnboarding()).catch(()=>{})
        go('capture')
        openPro(true)
      }}/></Footer>}
      {screen==='results'&&current&&<Footer><Action label={current.localSaved?'Saved on this iPhone':'Save cart'} kind="primary" disabled={current.localSaved} onPress={saveCartOnPhone}/></Footer>}
      {screen==='meal'&&meal&&<Footer><Action label={meal.cooked?'Undo cooking':'Mark cooked'} kind="primary" onPress={()=>changeMeal(meal.cooked?'undo':'cook')}/></Footer>}
    </KeyboardAvoidingView>
  </SafeAreaView>
}
const styles = StyleSheet.create({
  root:uiStyles.surface,flex:{flex:1},content:uiStyles.content,
  locked:{flex:1,padding:24,justifyContent:'center',gap:16},welcomeContent:{flexGrow:1,paddingHorizontal:24},welcome:{flexGrow:1,flexShrink:0,justifyContent:'center',gap:16,paddingVertical:24,width:'100%',maxWidth:420,alignSelf:'center'},
  welcomeBrand:{alignSelf:'flex-start',marginBottom:3},welcomeActions:{gap:10},
  cartContext:{flexDirection:'row',alignItems:'center',gap:12,maxWidth:'90%'},exampleCart:{width:70,height:60,borderRadius:8},
  total:{...typography.heading,color:palette.green},ingredients:{...typography.body,paddingVertical:8},manage:{gap:4,paddingVertical:7},
  legalLinks:{flexDirection:'row',justifyContent:'center',flexWrap:'wrap'},
  people:{alignSelf:'center',fontSize:15,fontWeight:'700',color:color.ink},
  photoEmpty:{minHeight:212,borderWidth:1,borderColor:palette.line,borderRadius:14,backgroundColor:palette.white,alignItems:'center',justifyContent:'center',padding:20,gap:9},photoGlyph:{color:palette.ink,fontSize:32},photoCopy:{...typography.body,textAlign:'center'},
  masthead:{minHeight:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  textAction:{minHeight:44,alignItems:'center',justifyContent:'center',paddingHorizontal:3},
  link:{fontSize:15,fontWeight:'700',color:color.green},
  title:typography.title,
  subheading:{fontSize:19,fontWeight:'700',color:color.ink},
  copy:typography.body,label:typography.label,
  glyph:{fontFamily:'MaterialSymbolsRounded'},focused:{borderWidth:2,borderColor:'#9B5E28'},pressed:{opacity:.72},disabled:{opacity:.47},
  wrap:{flexDirection:'row',flexWrap:'wrap',gap:8},
  hero:{width:'100%',height:200,borderRadius:22,backgroundColor:color.sage},
  onboardingPhoto:{height:225,borderRadius:14},
  thumb:{width:84,height:112,borderRadius:12,backgroundColor:color.sage},
  card:{padding:14,borderRadius:16,borderWidth:1,borderColor:color.line,backgroundColor:color.white,gap:9},
  mealRow:{minHeight:60,borderWidth:1,borderColor:color.line,borderRadius:15,padding:13,flexDirection:'row',alignItems:'center',gap:12,backgroundColor:color.white},
  mealText:{flex:1,gap:3},chevron:{fontSize:28,color:color.green},
  input:uiStyles.input,
  multiline:{minHeight:104,textAlignVertical:'top'},apple:{width:'100%',height:48},
  notice:{padding:14,borderRadius:12,backgroundColor:color.sage,color:color.ink,fontSize:16},
})
