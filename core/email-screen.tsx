import {useEffect,useState} from 'react'
import {KeyboardAvoidingView,ScrollView,Text} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {router,useLocalSearchParams} from 'expo-router'
import {AuthForm} from './auth-form'
import {typography,uiStyles} from './ui'
import {finishEmailLink} from './cloud'
export function EmailScreen({recovery=false}:{recovery?:boolean}){
  const params=useLocalSearchParams<{code?:string;token_hash?:string;error?:string;error_code?:string}>()
  const [notice,setNotice]=useState('This email link is invalid or expired.')
  const [status,setStatus]=useState<'pending'|'ready'|'failed'>('pending')
  const {code,token_hash,error,error_code}=params
  const hasLink=Boolean(code||token_hash||error||error_code)
  useEffect(()=>{
    let live=true
    const query=new URLSearchParams()
    if(code)query.set('code',code)
    if(token_hash)query.set('token_hash',token_hash)
    if(error)query.set('error',error)
    if(error_code)query.set('error_code',error_code)
    if(!query.size)return
    void finishEmailLink('cartmenu://auth/'+(recovery?'reset':'email')+'?'+query.toString(),recovery?'recovery':'confirmed').then(()=>{
      if(!live)return
      if(recovery)setStatus('ready')
      else router.replace('/')
    },(error:unknown)=>{if(live){setNotice(error instanceof Error?error.message:'This email link is invalid or expired.');setStatus('failed')}})
    return ()=>{live=false}
  },[code,token_hash,error,error_code,recovery])
  return <SafeAreaView style={uiStyles.surface}>
    <KeyboardAvoidingView style={{flex:1}} behavior="padding"><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={uiStyles.content}>
      {hasLink&&status==='pending'?<Text accessibilityLiveRegion="polite">Checking your email link…</Text>:status==='ready'?
        <AuthForm mode="reset" guest={()=>router.replace('/')} done={()=>router.replace('/')}/>:
        <><Text accessibilityRole="header" style={typography.heading}>{notice}</Text><AuthForm mode={recovery?'forgot':'signin'} guest={()=>router.replace('/')}/></>}
    </ScrollView></KeyboardAvoidingView>
  </SafeAreaView>
}
