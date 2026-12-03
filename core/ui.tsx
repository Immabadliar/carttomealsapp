import type {ReactNode} from 'react'
import {Image,Pressable,StyleSheet,Text,View} from 'react-native'

export const palette={paper:'#F8F6EF',ink:'#15261D',green:'#184832',muted:'#485A4F',line:'#D6DBD0',white:'#FFFDF8',sage:'#E3EADD'}
export const pillRadius=30
export const spacing={xs:4,sm:8,md:12,lg:16,xl:24,xxl:32}
export const typography=StyleSheet.create({
  title:{fontSize:37,fontWeight:'700',letterSpacing:-1.45,color:palette.ink},
  heading:{fontSize:21,fontWeight:'700',letterSpacing:-0.35,color:palette.ink},
  body:{fontSize:16,lineHeight:23,color:palette.muted},
  label:{fontSize:15,fontWeight:'600',color:palette.ink},
  detail:{fontSize:14,lineHeight:19,color:palette.muted},
})
export function Action({label,onPress,kind='secondary',disabled=false,selected}:{label:string;onPress:()=>void;kind?:'primary'|'secondary'|'text'|'choice'|'danger';disabled?:boolean;selected?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress} style={({pressed})=>[styles.action,kind==='primary'&&styles.primary,kind==='text'&&styles.text,kind==='choice'&&styles.choice,selected&&styles.chosen,(pressed||disabled)&&styles.pressed]}>
    <Text style={[styles.actionLabel,(kind==='primary'||selected)&&styles.light,kind==='text'&&styles.actionLink,kind==='danger'&&styles.danger]}>{selected?'✓  ':''}{label}</Text>
  </Pressable>
}
export function Feedback({children,error=false}:{children:ReactNode;error?:boolean}){
  return <View style={[styles.feedback,error&&styles.feedbackError]}>
    <Text accessibilityLiveRegion={error?'assertive':'polite'} style={[typography.body,error&&styles.feedbackErrorText]}>{children}</Text>
  </View>
}
export function Skeleton({label,compact=false}:{label:string;compact?:boolean}){
  return <View accessible accessibilityLabel={label} accessibilityState={{busy:true}}
    style={[styles.skeleton,compact&&styles.skeletonCompact]}>
    <View style={[styles.skeletonBar,{width:'52%',height:compact?16:26}]}/>
    <View style={[styles.skeletonBar,{width:'74%'}]}/>
    {!compact&&<View style={[styles.skeletonBar,{width:'100%',height:54,borderRadius:pillRadius}]}/>}
  </View>
}
export function OrDivider(){
  return <View style={styles.divider} accessible accessibilityLabel="or">
    <View style={styles.rule}/><Text style={typography.detail}>or</Text><View style={styles.rule}/>
  </View>
}
export function Row({title,detail,meta,onPress,menu=false}:{title:string;detail?:string;meta?:string;onPress:()=>void;menu?:boolean}){
  return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>[styles.row,menu&&styles.menuRow,pressed&&styles.rowPressed]}>
    <View style={styles.rowBody}><Text style={styles.rowTitle}>{title}</Text>{detail&&<Text style={typography.detail}>{detail}</Text>}</View>
    {meta&&<Text style={typography.detail}>{meta}</Text>}<Text accessibilityElementsHidden importantForAccessibility="no" style={styles.chevron}>›</Text>
  </Pressable>
}
export function BottomTabs<Key extends string>({items,active,onSelect}:{items:readonly {key:Key;label:string;glyph:string}[];active:Key;onSelect:(key:Key)=>void}) {
  return <View accessibilityRole="tablist" style={styles.tabs}>{items.map(item=>{
    const selected=item.key===active
    return <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{selected}} onPress={()=>onSelect(item.key)}
      style={({pressed})=>[styles.tab,selected&&styles.chosen,pressed&&styles.pressed]}>
      {!!item.glyph&&<Text accessible={false} accessibilityElementsHidden importantForAccessibility="no" style={[styles.tabGlyph,selected&&styles.light]}>{item.glyph}</Text>}
      <Text style={[styles.tabLabel,selected&&styles.light]}>{item.label}</Text>
    </Pressable>
  })}</View>
}
export function Footer({children}:{children:ReactNode}){
  return <View style={styles.footer}>{children}</View>
}
export function Section({title,children}:{title?:string;children:ReactNode}){
  return <View style={styles.section}>{title&&<Text accessibilityRole="header" style={typography.heading}>{title}</Text>}{children}</View>
}
export function Wordmark({hero=false}:{hero?:boolean}){
  return <View accessible accessibilityLabel="Cart Menu" style={[styles.brand,hero&&styles.heroBrand]}>
    <Image source={require('../assets/cart-menu-logo.png')} style={[styles.brandMark,hero&&styles.heroMark]} accessibilityElementsHidden/>
    {!hero&&<Text style={styles.wordmark}>Cart Menu</Text>}
  </View>
}
export const uiStyles=StyleSheet.create({surface:{flex:1,backgroundColor:palette.paper},content:{paddingHorizontal:24,paddingTop:12,paddingBottom:24,gap:16},form:{gap:12},input:{minHeight:50,borderRadius:8,borderWidth:1,borderColor:palette.line,paddingHorizontal:12,paddingVertical:10,fontSize:17,color:palette.ink,backgroundColor:palette.white}})
const styles=StyleSheet.create({
  action:{minHeight:52,justifyContent:'center',alignItems:'center',borderRadius:pillRadius,paddingVertical:10,paddingHorizontal:14,borderWidth:1,borderColor:palette.line,backgroundColor:palette.white},
  primary:{minHeight:54,borderColor:'#121212',backgroundColor:'#121212'},text:{borderWidth:0,backgroundColor:'transparent'},choice:{minHeight:44},chosen:{backgroundColor:'#121212',borderColor:'#121212'},
  actionLabel:{color:palette.ink,fontSize:16,fontWeight:'700',textAlign:'center'},actionLink:{color:palette.green},light:{color:palette.white},danger:{color:'#8D342C'},pressed:{opacity:0.55},
  feedback:{padding:12,backgroundColor:palette.sage,borderRadius:12},
  feedbackError:{backgroundColor:'#F6E5DF'},feedbackErrorText:{color:'#7B2F25'},
  skeleton:{gap:14,paddingVertical:18},skeletonCompact:{minHeight:72,paddingHorizontal:16,borderRadius:pillRadius,backgroundColor:palette.white},
  skeletonBar:{height:12,borderRadius:6,backgroundColor:palette.line},
  divider:{flexDirection:'row',alignItems:'center',gap:spacing.md,paddingVertical:spacing.xs},rule:{flex:1,height:StyleSheet.hairlineWidth,backgroundColor:palette.line},
  footer:{paddingHorizontal:24,paddingTop:12,paddingBottom:8,borderTopWidth:StyleSheet.hairlineWidth,borderColor:palette.line,backgroundColor:palette.paper,gap:4},
  row:{minHeight:62,borderRadius:12,overflow:'hidden',backgroundColor:'transparent',flexDirection:'row',alignItems:'center',gap:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:palette.line,paddingVertical:12},
  menuRow:{paddingHorizontal:14,borderBottomWidth:0,backgroundColor:palette.white},
  tabs:{flexDirection:'row',paddingHorizontal:12,paddingVertical:7,gap:6,borderTopWidth:StyleSheet.hairlineWidth,borderColor:palette.line,backgroundColor:palette.paper},
  tab:{flex:1,minHeight:48,borderRadius:pillRadius,alignItems:'center',justifyContent:'center',gap:2,paddingHorizontal:5,paddingVertical:5},
  tabGlyph:{fontFamily:'MaterialSymbolsRounded',fontSize:20,color:palette.ink},tabLabel:{fontSize:12,fontWeight:'700',color:palette.ink,textAlign:'center'},
  rowBody:{flex:1,gap:3},rowPressed:{backgroundColor:palette.sage},rowTitle:{fontSize:17,fontWeight:'600',color:palette.ink},chevron:{fontSize:25,color:palette.green},
  section:{gap:6},
  brand:{flexDirection:'row',alignItems:'center',gap:9},brandMark:{width:32,height:32,borderRadius:8},wordmark:{fontWeight:'800',letterSpacing:-0.65,fontSize:23,color:palette.ink},
  heroBrand:{justifyContent:'center'},heroMark:{width:92,height:92,borderRadius:22},
})
