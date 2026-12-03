import {Linking,Pressable,ScrollView,Text,View} from 'react-native'
import {router} from 'expo-router'
import {SafeAreaView} from 'react-native-safe-area-context'
import {legalDocument,legalTitles} from './legal'
import type {LegalKind} from './legal'
import {Action,Section,palette,typography,uiStyles} from './ui'
export function LegalScreen({kind}:{kind:LegalKind}){
  const sections=legalDocument(kind,{operator:process.env.EXPO_PUBLIC_LEGAL_OPERATOR,effective:process.env.EXPO_PUBLIC_LEGAL_EFFECTIVE_DATE,contact:process.env.EXPO_PUBLIC_SUPPORT_EMAIL})
  return <SafeAreaView style={uiStyles.surface}>
    <ScrollView contentContainerStyle={uiStyles.content}>
      <View style={{alignSelf:'flex-start'}}><Action label="‹ Back" kind="text" onPress={()=>router.canGoBack()?router.back():router.replace('/')}/></View>
      <Text selectable accessibilityRole="header" style={typography.title}>{legalTitles[kind]}</Text>
      {sections.map(section=><Section key={section.heading} title={section.heading}>
        {section.paragraphs.map(paragraph=><Text selectable key={paragraph} style={typography.body}>{paragraph}</Text>)}
        {section.links?.map(link=><Pressable key={link.url} accessibilityRole="link" onPress={()=>void Linking.openURL(link.url)} style={{minHeight:44,justifyContent:'center'}}><Text style={[typography.label,{color:palette.green,textDecorationLine:'underline'}]}>{link.label}</Text></Pressable>)}
      </Section>)}
    </ScrollView>
  </SafeAreaView>
}
