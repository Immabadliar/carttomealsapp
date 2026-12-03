import * as SecureStore from 'expo-secure-store'
const key='cartmenu.signup-onboarding'
export async function rememberSignup(email:string){
  await SecureStore.setItemAsync(key,email.trim().toLowerCase())
}
export async function hasSignupOnboarding(email:string|undefined){
  if(!email)return false
  return (await SecureStore.getItemAsync(key))===email.trim().toLowerCase()
}
export async function finishSignupOnboarding(){
  await SecureStore.deleteItemAsync(key)
}
