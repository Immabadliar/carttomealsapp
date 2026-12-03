import {createClient} from 'npm:@supabase/supabase-js@2.120.0'
export class RequestError extends Error {
  constructor(message:string, readonly status = 400) { super(message) }
}
export const environment = () => Deno.env.get('APPLE_BILLING_ENVIRONMENT') === 'Production' ? 'Production' : 'Sandbox'
export const db = () => createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
export async function requester(req:Request,allowGuest=false) {
  const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) throw new RequestError('Sign in first.',401)
  const {data,error} = await db().auth.getUser(token)
  if (error || !data.user) throw new RequestError('Sign in again.',401)
  if(data.user.is_anonymous&&!allowGuest)throw new RequestError('Create an account to use this feature.',403)
  return data.user
}
export async function requireActivePro(client:ReturnType<typeof db>,owner:string){
  const {data,error}=await client.rpc('subscription_status',{owner,billing_environment:environment()})
  if(error)throw new RequestError('Could not verify your subscription.',503)
  if(!data?.active)throw new RequestError('An active Cart Menu subscription is required.',402)
}
export function serve(handler:(req:Request,body:Record<string,unknown>)=>Promise<unknown>,maxBytes=128_000) {
  Deno.serve(async req => {
    try {
      if (req.method !== 'POST') throw new RequestError('Use POST.',405)
      const reader = req.body?.getReader()
      if(!reader) throw new RequestError('Provide a request body.')
      const decoder=new TextDecoder()
      let text='', bytes=0
      for(;;) {
        const {done,value}=await reader.read()
        if(done)break
        bytes+=value.byteLength
        if(bytes>maxBytes){await reader.cancel();throw new RequestError('Request too large.',413)}
        text+=decoder.decode(value,{stream:true})
      }
      let body
      try { body = JSON.parse(text+decoder.decode()) } catch { throw new RequestError('Invalid JSON.') }
      if (!body || Array.isArray(body) || typeof body !== 'object') throw new RequestError('Invalid request body.')
      return Response.json(await handler(req,body))
    } catch (error) {
      return error instanceof RequestError
        ? Response.json({error:error.message},{status:error.status})
        : Response.json({error:'Service temporarily unavailable.'},{status:503})
    }
  })
}
