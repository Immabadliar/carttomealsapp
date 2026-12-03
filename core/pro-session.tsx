import {createContext,useContext,useState} from 'react'
import type {ReactNode} from 'react'
import {router} from 'expo-router'
import {demoEnabled} from './demo'

export const developerEnabled=__DEV__&&demoEnabled(true,process.env.EXPO_PUBLIC_DEMO)
export type PurchaseOutcome='active'|'pending'|'cancelled'|'failed'|'expired'
export type Scenario={active:boolean;outcome:PurchaseOutcome}
type Visit={finish:()=>void;activation?:()=>void;intent?:string|null;signup?:boolean;gate?:boolean}
type Controller={
  visit:Visit|null;bypassed:boolean;bypass:()=>void;exitDemo:()=>void;open:(visit:Visit)=>void;close:()=>void;scenario:Scenario|null;setScenario:(scenario:Scenario|null)=>void;
}
const Context=createContext<Controller|null>(null)
export function ProSession({children}:{children:ReactNode}){
  const [visit,setVisit]=useState<Visit|null>(null)
  const [bypassed,setBypassed]=useState(false)
  const [scenario,setScenario]=useState<Scenario|null>(null)
  const controller:Controller={
    visit,bypassed:__DEV__&&bypassed,bypass(){if(__DEV__){setBypassed(true);setScenario({active:true,outcome:'active'})}},exitDemo(){if(__DEV__){setBypassed(false);setScenario(null)}},open(next){setVisit(next);router.push('/pro')},
    close(){setVisit(null);if(router.canGoBack())router.back();else router.replace('/')},
    scenario:__DEV__?scenario:null,
    setScenario(next){if(developerEnabled)setScenario(next)},
  }
  return <Context.Provider value={controller}>{children}</Context.Provider>
}
export function useProSession(){
  const context=useContext(Context)
  if(!context)throw new Error('ProSession is missing.')
  return context
}
