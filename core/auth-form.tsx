import {useEffect,useRef,useState} from 'react'
import type {ComponentRef} from 'react'
import {AccessibilityInfo,Keyboard,Pressable,StyleSheet,Text,TextInput,View} from 'react-native'
import * as Apple from 'expo-apple-authentication'
import {appleLogin,cloud,recoveryRedirect} from './cloud'
import {rememberSignup} from './onboarding'
import {authErrorFeedback} from './auth-feedback'
import {Action,Feedback,OrDivider,palette,pillRadius,typography,uiStyles} from './ui'

export function AppleContinue({onPress}:{onPress:()=>void}) {
  return <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
    buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK} cornerRadius={pillRadius}
    style={styles.apple} onPress={onPress}/>
}
type Mode='signin'|'signup'|'forgot'|'reset'|'verify'
export function AuthForm({mode:requested='signin',guest,done,enabled=true,backLabel='Back'}:{mode?:Mode;guest:()=>void;done?:()=>void;enabled?:boolean;backLabel?:string}) {
  const passwordField=useRef<ComponentRef<typeof TextInput>>(null)
  const [mode,setMode]=useState<Mode>(requested)
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [code,setCode]=useState('')
  const [visible,setVisible]=useState(false)
  const inFlight=useRef(false)
  const [busy,setBusy]=useState<'submit'|'resend'|null>(null)
  const [notice,setNotice]=useState<{text:string;error:boolean}|null>(null)
  const [nextSend,setNextSend]=useState(0)
  const [now,setNow]=useState(Date.now)
  const seconds=Math.max(0,Math.ceil((nextSend-now)/1000))
  useEffect(()=>{
    if(!seconds)return
    const timer=setTimeout(()=>setNow(Date.now()),Math.min(1000,nextSend-now))
    return ()=>clearTimeout(timer)
  },[seconds,nextSend,now])
  function report(text:string,error=false){
    setNotice({text,error})
    AccessibilityInfo.announceForAccessibility(text)
  }
  function coolDown(wait=60){
    const time=Date.now()
    setNow(time);setNextSend(time+wait*1000)
  }
  const primary={signin:'Sign in',signup:'Create account',forgot:'Send reset link',reset:'Save new password',verify:'Verify email'}[mode]
  const passwordType=mode==='signin'?'password':'newPassword'
  function switchTo(next:Mode){setMode(next);setCode('');setPassword('');setVisible(false);setNotice(null)}
  async function run(task:()=>Promise<void>,kind:'submit'|'resend'='submit'){
    if(inFlight.current)return
    if(!cloud||!enabled){report('Account access is temporarily unavailable. Try again in a moment.',true);return}
    inFlight.current=true
    setBusy(kind);setNotice(null)
    try{await task()}catch(error){
      const feedback=authErrorFeedback(error,mode,kind==='resend')
      if(feedback){if(feedback.wait&&kind==='resend')coolDown(feedback.wait);report(feedback.message,true)}
    }finally{inFlight.current=false;setBusy(null)}
  }
  async function submit(){
    if(inFlight.current)return
    const address=email.trim()
    if(mode!=='reset'&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)){report('Enter a valid email address.',true);return}
    if(mode==='verify'&&code.length!==6){report('Enter the six-digit code.',true);return}
    if(mode!=='forgot'&&mode!=='verify'&&(!password||(mode!=='signin'&&password.length<8))){report(mode==='signin'?'Enter your password.':'Choose at least eight characters.',true);return}
    await run(async()=>{
      if(!cloud)return
      if(mode==='forgot'){
        const {error}=await cloud.auth.resetPasswordForEmail(address,{redirectTo:recoveryRedirect})
        if(error)throw error
        report('If an account exists for this email, you’ll get a password reset link.')
      }else if(mode==='signup'){
        await rememberSignup(address)
        const {data,error}=await cloud.auth.signUp({email:address,password})
        if(error)throw error
        if(data.session){Keyboard.dismiss();done?.()}
        else{switchTo('verify');coolDown()}
      }else if(mode==='verify'){
        await rememberSignup(address)
        const {error}=await cloud.auth.verifyOtp({email:address,token:code,type:'email'})
        if(error)throw error
        Keyboard.dismiss();done?.()
      }else if(mode==='reset'){
        const {error}=await cloud.auth.updateUser({password})
        if(error)throw error
        Keyboard.dismiss();done?.()
      }else{
        const {error}=await cloud.auth.signInWithPassword({email:address,password})
        if(error?.code==='email_not_confirmed'){
          switchTo('verify')
          report('Enter your signup code, or request a new one below.')
          return
        }
        if(error)throw error
        Keyboard.dismiss();done?.()
      }
    })
  }
  async function resend(){
    if(seconds>0)return
    await run(async()=>{
      if(!cloud)return
      const {error}=await cloud.auth.resend({type:'signup',email:email.trim()})
      if(error)throw error
      setCode('')
      coolDown()
      report('A new code is on its way. Use the latest email.')
    },'resend')
  }
  return <View style={styles.form}>
    <Text accessibilityRole="header" style={styles.title}>{{signin:'Sign in',signup:'Create an account',forgot:'Reset your password',reset:'Choose a new password',verify:'Verify your email'}[mode]}</Text>
    {mode==='verify'&&<View style={styles.field}>
      <Text style={typography.body}>Enter the six-digit code sent to {email.trim()}.</Text>
      <TextInput accessibilityLabel="Verification code" style={[styles.input,styles.code]} editable={!busy} value={code}
        onChangeText={value=>setCode(value.replace(/[^0-9]/g,'').slice(0,6))}
        keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoFocus/>
    </View>}
    {mode!=='reset'&&mode!=='verify'&&<View style={styles.field}><Text style={styles.label}>Email</Text>
      <TextInput accessibilityLabel="Email" style={styles.input} editable={!busy} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" returnKeyType={mode==='forgot'?'send':'next'} onSubmitEditing={mode==='forgot'?()=>void submit():()=>passwordField.current?.focus()}/>
    </View>}
    {mode!=='forgot'&&mode!=='verify'&&<View style={styles.field}><Text style={styles.label}>{mode==='reset'?'New password':'Password'}</Text>
      <View style={styles.password}><TextInput ref={passwordField} accessibilityLabel={mode==='reset'?'New password':'Password'} style={[styles.input,styles.passwordInput]} editable={!busy} value={password} onChangeText={setPassword} secureTextEntry={!visible} textContentType={passwordType} autoComplete={mode==='signin'?'current-password':'new-password'} autoCapitalize="none" autoCorrect={false} returnKeyType="go" onSubmitEditing={()=>void submit()}/>
      <Pressable accessibilityRole="button" accessibilityLabel={visible?'Hide password':'Show password'} style={styles.toggle} onPress={()=>setVisible(!visible)}><Text style={styles.link}>{visible?'Hide':'Show'}</Text></Pressable></View>
    </View>}
    {notice&&<Feedback error={notice.error}>{notice.text}</Feedback>}
    <Action kind="primary" label={busy==='submit'?(mode==='verify'?'Verifying…':'Please wait…'):primary} disabled={!!busy} onPress={()=>void submit()}/>
    {mode==='verify'&&<>
      <Action kind="text" label={busy==='resend'?'Sending code…':seconds?`Resend in ${seconds}s`:'Resend code'} disabled={!!busy||seconds>0} onPress={()=>void resend()}/>
      <Action kind="text" label="Change email" disabled={!!busy} onPress={()=>{setNextSend(0);switchTo('signup')}}/>
    </>}
    {mode==='signin'&&<>
      <Pressable accessibilityRole="button" onPress={()=>switchTo('forgot')} style={styles.linkAction}><Text style={styles.link}>Forgot password?</Text></Pressable>
      <OrDivider/><AppleContinue onPress={()=>void run(async()=>{await appleLogin();done?.()})}/>
      <Pressable accessibilityRole="button" onPress={()=>switchTo('signup')} style={styles.linkAction}><Text style={styles.link}>Create an account</Text></Pressable>
    </>}
    {(mode==='forgot'||mode==='signup')&&<Pressable accessibilityRole="button" onPress={()=>switchTo('signin')} style={styles.linkAction}><Text style={styles.link}>Back to sign in</Text></Pressable>}
    <Pressable accessibilityRole="button" disabled={!!busy} onPress={guest} style={styles.linkAction}><Text style={styles.link}>{mode==='reset'?'Cancel reset':backLabel}</Text></Pressable>
  </View>
}
const styles=StyleSheet.create({
  form:{...uiStyles.form,paddingBottom:16},title:typography.title,
  field:{gap:6},label:{fontSize:15,fontWeight:'600',color:'#18241C'},
  input:uiStyles.input,code:{fontSize:26,letterSpacing:5,textAlign:'center'},
  password:{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:'#aab5a9',borderRadius:10,backgroundColor:'#FFFDF8'},
  passwordInput:{flex:1,borderWidth:0,backgroundColor:'transparent'},toggle:{paddingHorizontal:14,minHeight:44,justifyContent:'center'},
  linkAction:{minHeight:44,justifyContent:'center',alignItems:'center'},link:{fontSize:15,fontWeight:'700',color:palette.green},apple:{height:52,width:'100%'},
})
