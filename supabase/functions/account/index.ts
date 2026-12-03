import {importPKCS8,SignJWT} from 'npm:jose@6.2.19'
import {db,requester,RequestError,serve} from '../_shared/http.ts'
const tokenUrl='https://appleid.apple.com/auth/token'
const revokeUrl='https://appleid.apple.com/auth/revoke'
async function appleClient() {
  const client_id=Deno.env.get('APPLE_BUNDLE_ID'), team=Deno.env.get('APPLE_SIGNIN_TEAM_ID')
  const keyId=Deno.env.get('APPLE_SIGNIN_KEY_ID'), encoded=Deno.env.get('APPLE_SIGNIN_KEY_BASE64')
  if(!client_id||!team||!keyId||!encoded)return null
  const key=await importPKCS8(atob(encoded),'ES256')
  return {client_id,client_secret:await new SignJWT({}).setProtectedHeader({alg:'ES256',kid:keyId})
    .setIssuer(team).setSubject(client_id).setAudience('https://appleid.apple.com').setIssuedAt().setExpirationTime('5m').sign(key)}
}
serve(async(req,body)=>{
  const user=await requester(req)
  const client=db()
  const appleIdentity=user.identities?.some(identity=>identity.provider==='apple')
  if(body.action==='apple-code'){
    if(!appleIdentity||typeof body.code!=='string'||body.code.length>2000)throw new RequestError('Apple sign-in is required.')
    const auth=await appleClient()
    if(!auth)return {linked:false}
    const response=await fetch(tokenUrl,{method:'POST',body:new URLSearchParams({...auth,code:body.code,grant_type:'authorization_code'})})
    if(!response.ok)throw new RequestError('Apple credential could not be stored. Try signing in again.',503)
    const {refresh_token,id_token}=await response.json()
    if(typeof refresh_token!=='string'||typeof id_token!=='string')throw new RequestError('Apple credential was unavailable.',503)
    const parts=id_token.split('.')
    const subject=JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/'))).sub
    if(!user.identities?.some(identity=>identity.provider==='apple'&&(identity.identity_data?.sub===subject||identity.id===subject)))
      throw new RequestError('Apple credential does not match this account.',409)
    const {error}=await client.rpc('apple_credential',{owner:user.id,token:refresh_token})
    if(error)throw error
    return {linked:true}
  }
  if(body.action!=='delete')throw new RequestError('Unknown action.')
  let manualAppleRevocation=false
  if(appleIdentity){
    const auth=await appleClient()
    const {data:token,error}=await client.rpc('apple_credential',{owner:user.id})
    if(error)throw error
    if(auth&&token){
      const response=await fetch(revokeUrl,{method:'POST',body:new URLSearchParams({...auth,token,token_type_hint:'refresh_token'})}).catch(()=>null)
      manualAppleRevocation=!response?.ok
    }else manualAppleRevocation=true
  }
  const {error}=await client.auth.admin.deleteUser(user.id)
  if(error)throw error
  return {deleted:true,manualAppleRevocation}
})
