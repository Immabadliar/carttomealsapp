import {useRef,useState} from 'react'
import type {ComponentRef} from 'react'
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native'
import * as Apple from 'expo-apple-authentication'
import {appleLogin,cloud,recoveryRedirect} from './cloud'
import {rememberSignup,finishSignupOnboarding} from './onboarding'
import {Action,OrDivider,palette,pillRadius,typography,uiStyles} from './ui'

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
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const primary={signin:'Sign in',signup:'Create account',forgot:'Send reset link',reset:'Save new password',verify:'Verify email'}[mode]
  const passwordType=mode==='signin'?'password':'newPassword'
  function switchTo(next:Mode){setMode(next);setCode('');setPassword('');setVisible(false);setNotice('')}
  async function run(task:()=>Promise<void>){
    if(busy)return
    if(!cloud||!enabled){setNotice('Account access is temporarily unavailable. Try again in a moment.');return}
    setBusy(true);setNotice('')
    try{await task()}catch(error){
      const issue=error as {code?:string;message?:string}
      if(issue.code!=='ERR_REQUEST_CANCELED')setNotice(issue.code==='invalid_credentials'?'Email or password is incorrect.':issue.code==='otp_expired'?'That code is invalid or expired. Try again or request a new code.':issue.message??'Please try again.')
    }finally{setBusy(false)}
  }
  async function submit(){
    const address=email.trim()
    if(mode!=='reset'&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)){setNotice('Enter a valid email address.');return}
    if(mode==='verify'&&code.length!==6){setNotice('Enter the six-digit code.');return}
    if(mode!=='forgot'&&mode!=='verify'&&(!password||(mode!=='signin'&&password.length<8))){setNotice(mode==='signin'?'Enter your password.':'Choose at least eight characters.');return}
    await run(async()=>{
      if(!cloud)return
      if(mode==='forgot'){
        const {error}=await cloud.auth.resetPasswordForEmail(address,{redirectTo:recoveryRedirect})
        if(error)throw error
        setNotice('If an account exists for this email, you’ll get a password reset link.')
      }else if(mode==='signup'){
        await rememberSignup(address)
        const {data,error}=await cloud.auth.signUp({email:address,password})
        if(error){await finishSignupOnboarding();throw error}
        if(data.session)done?.()
        else switchTo('verify')
      }else if(mode==='verify'){
        await rememberSignup(address)
        const {error}=await cloud.auth.verifyOtp({email:address,token:code,type:'email'})
        if(error)throw error
        done?.()
      }else if(mode==='reset'){
        const {error}=await cloud.auth.updateUser({password})
        if(error)throw error
        done?.()
      }else{
        const {error}=await cloud.auth.signInWithPassword({email:address,password})
        if(error?.code==='email_not_confirmed'){
          switchTo('verify')
          setNotice('Enter your signup code, or request a new one below.')
          return
        }
        if(error)throw error
        done?.()
      }
    })
  }
  async function resend(){
    await run(async()=>{
      if(!cloud)return
      const {error}=await cloud.auth.resend({type:'signup',email:email.trim()})
      if(error)throw error
      setCode('')
      setNotice('A new code is on its way.')
    })
  }
  return <View style={styles.form}>
    <Text accessibilityRole="header" style={styles.title}>{{signin:'Sign in',signup:'Create an account',forgot:'Reset your password',reset:'Choose a new password',verify:'Verify your email'}[mode]}</Text>
    {mode==='verify'&&<View style={styles.field}>
      <Text style={typography.body}>Enter the six-digit code sent to {email.trim()}.</Text>
      <TextInput accessibilityLabel="Verification code" style={[styles.input,styles.code]} value={code}
        onChangeText={value=>setCode(value.replace(/[^0-9]/g,'').slice(0,6))}
        keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoFocus/>
    </View>}
    {mode!=='reset'&&mode!=='verify'&&<View style={styles.field}><Text style={styles.label}>Email</Text>
      <TextInput accessibilityLabel="Email" style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" returnKeyType={mode==='forgot'?'send':'next'} onSubmitEditing={mode==='forgot'?()=>void submit():()=>passwordField.current?.focus()}/>
    </View>}
    {mode!=='forgot'&&mode!=='verify'&&<View style={styles.field}><Text style={styles.label}>{mode==='reset'?'New password':'Password'}</Text>
      <View style={styles.password}><TextInput ref={passwordField} accessibilityLabel={mode==='reset'?'New password':'Password'} style={[styles.input,styles.passwordInput]} value={password} onChangeText={setPassword} secureTextEntry={!visible} textContentType={passwordType} autoComplete={mode==='signin'?'current-password':'new-password'} autoCapitalize="none" autoCorrect={false} returnKeyType="go" onSubmitEditing={()=>void submit()}/>
      <Pressable accessibilityRole="button" accessibilityLabel={visible?'Hide password':'Show password'} style={styles.toggle} onPress={()=>setVisible(!visible)}><Text style={styles.link}>{visible?'Hide':'Show'}</Text></Pressable></View>
    </View>}
    {!!notice&&<Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
    <Action kind="primary" label={busy?'Please wait…':primary} disabled={busy} onPress={()=>void submit()}/>
    {mode==='verify'&&<>
      <Action kind="text" label="Resend code" disabled={busy} onPress={()=>void resend()}/>
      <Action kind="text" label="Change email" disabled={busy} onPress={()=>switchTo('signup')}/>
    </>}
    {mode==='signin'&&<>
      <Pressable accessibilityRole="button" onPress={()=>switchTo('forgot')} style={styles.linkAction}><Text style={styles.link}>Forgot password?</Text></Pressable>
      <OrDivider/><AppleContinue onPress={()=>void run(async()=>{await appleLogin();done?.()})}/>
      <Pressable accessibilityRole="button" onPress={()=>switchTo('signup')} style={styles.linkAction}><Text style={styles.link}>Create an account</Text></Pressable>
    </>}
    {(mode==='forgot'||mode==='signup')&&<Pressable accessibilityRole="button" onPress={()=>switchTo('signin')} style={styles.linkAction}><Text style={styles.link}>Back to sign in</Text></Pressable>}
    <Pressable accessibilityRole="button" onPress={guest} style={styles.linkAction}><Text style={styles.link}>{mode==='reset'?'Cancel reset':backLabel}</Text></Pressable>
  </View>
}
const styles=StyleSheet.create({
  form:{...uiStyles.form,paddingBottom:16},title:typography.title,
  field:{gap:6},label:{fontSize:15,fontWeight:'600',color:'#18241C'},
  input:uiStyles.input,code:{fontSize:26,letterSpacing:5,textAlign:'center'},
  password:{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:'#aab5a9',borderRadius:10,backgroundColor:'#FFFDF8'},
  passwordInput:{flex:1,borderWidth:0,backgroundColor:'transparent'},toggle:{paddingHorizontal:14,minHeight:44,justifyContent:'center'},
  linkAction:{minHeight:44,justifyContent:'center',alignItems:'center'},link:{fontSize:15,fontWeight:'700',color:palette.green},apple:{height:52,width:'100%'},
  notice:{fontSize:15,lineHeight:21,color:palette.muted},
})
