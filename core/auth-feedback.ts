export function authErrorFeedback(error:unknown, mode:string, resend=false):{message:string;wait?:number}|null {
  const issue=error as {code?:string;status?:number;name?:string;message?:string}|null
  if(issue?.code==='ERR_REQUEST_CANCELED')return null
  const code=issue?.code
  const seconds=Number(issue?.message?.match(/\b(\d+)\s+seconds?\b/i)?.[1])
  if(code==='over_email_send_rate_limit'||code==='over_request_rate_limit'||issue?.status===429){
    if(Number.isFinite(seconds)&&seconds>0&&seconds<=3600)
      return {message:'It’s too soon to send another email. Use the code you already received or try again when the timer ends.',wait:seconds}
    return {message:resend?'Email sending is temporarily limited. Use the latest code or try again in a few minutes.':'Too many attempts. Wait a few minutes and try again.',wait:resend?60:undefined}
  }
  if(code==='otp_expired'||code==='otp_invalid')
    return {message:'That code is incorrect or expired. Check the latest email or request a new code.'}
  if(code==='invalid_credentials')return {message:'Email or password is incorrect.'}
  if(code==='weak_password')return {message:'Choose a stronger password and try again.'}
  if(code==='user_already_exists'||code==='email_exists')return {message:'An account already uses this email. Sign in or reset your password.'}
  if(code==='request_timeout'||issue?.name==='AuthRetryableFetchError'||issue?.name==='TypeError'||!!issue?.status&&issue.status>=500)
    return {message:'Cart Menu couldn’t reach the account service. Check your connection and try again.'}
  return {message:mode==='verify'?'Couldn’t verify your email. Check the code and try again.':'Couldn’t complete that request. Try again.'}
}
