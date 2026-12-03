import 'react-native-url-polyfill/auto'
import {createClient} from '@supabase/supabase-js'
import * as SecureStore from 'expo-secure-store'
import * as Apple from 'expo-apple-authentication'
import * as Crypto from 'expo-crypto'
import {AppState} from 'react-native'
import type {Plan} from './model'
import type {Item} from '../supabase/functions/_shared/planner'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export const cloud = url && key ? createClient(url,key,{
  auth:{storage:SecureStoreAdapter(),autoRefreshToken:true,persistSession:true,detectSessionInUrl:false,flowType:'pkce'},
}) : null

function SecureStoreAdapter() {
  return {
    getItem: (name: string) => SecureStore.getItemAsync(name),
    setItem: (name: string, value: string) => SecureStore.setItemAsync(name,value,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}),
    removeItem: (name: string) => SecureStore.deleteItemAsync(name),
  }
}
AppState.addEventListener('change',state => {
  if (state === 'active') void cloud?.auth.startAutoRefresh()
  else void cloud?.auth.stopAutoRefresh()
})
export async function appleLogin() {
  if (!cloud) throw new Error('Cloud sign-in is unavailable.')
  const raw = Crypto.randomUUID()
  const nonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,raw)
  const result = await Apple.signInAsync({nonce,requestedScopes:[Apple.AppleAuthenticationScope.EMAIL]})
  if (!result.identityToken) throw new Error('Apple did not return an identity token.')
  const {error} = await cloud.auth.signInWithIdToken({provider:'apple',token:result.identityToken,nonce:raw})
  if (error) throw error
  if (result.authorizationCode) {
    await invoke('account',{action:'apple-code',code:result.authorizationCode})
  }
}
export async function invoke<T>(fn: string, body: unknown, expectedUser?:string,signal?:AbortSignal): Promise<T> {
  if (!cloud) throw new Error('Cloud connection unavailable.')
  const {data:{session}} = await cloud.auth.getSession()
  if(!session||(expectedUser&&session.user.id!==expectedUser))throw new Error('Sign in again to sync.')
  const {data,error} = await cloud.functions.invoke(fn,{signal,body:body as Record<string,unknown>,headers:{Authorization:'Bearer '+session.access_token}})
  if (error) {
    const details = await error.context?.json?.().catch(() => null)
    throw new Error(details?.error ?? 'Cloud request unavailable. Your local plan is still on this iPhone.')
  }
  return data as T
}
export type PlanAction =
  | {action:'save'; plan:Plan}
  | {action:'rename'; name:string}
  | {action:'replace-cart'; items:Item[]}
  | {action:'household';household:number}
  | {action:'cook'|'undo'; index:number}
  | {action:'portions'; index:number; servings:number}
  | {action:'swap'; index:number; recipeId:string}
  | {action:'delete'}
export type PendingAction = PlanAction & {id:string; version:number; requestId:string}

export const emailRedirect = 'cartmenu://auth/email'
export const recoveryRedirect = 'cartmenu://auth/reset'
let consumedLink: string|undefined
let linkTask: Promise<'confirmed'|'recovery'>|undefined
export function finishEmailLink(url:string,kind:'confirmed'|'recovery') {
  if(consumedLink===url&&linkTask)return linkTask
  consumedLink=url
  linkTask=(async()=>{
    if(!cloud)throw new Error('Email sign-in is temporarily unavailable.')
    const clean=url.replace('#','?')
    const params=new URL(clean).searchParams
    if(params.has('error')||params.has('error_code'))throw new Error('This link has expired or was already used. Request a new email.')
    const hash=params.get('token_hash')
    const code=params.get('code')
    const result=hash?await cloud.auth.verifyOtp({token_hash:hash,type:kind==='recovery'?'recovery':'email'}):
      code?await cloud.auth.exchangeCodeForSession(code):null
    if(!result||result.error||!result.data.session)throw new Error('This link could not be verified. Request a new email.')
    return kind
  })()
  return linkTask
}

