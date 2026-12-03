import type {ExpoConfig} from 'expo/config'
const config: ExpoConfig = {
  name: 'Cart Menu', slug: 'cart-menu', scheme: 'cartmenu', version: '1.0.0',
  icon:'./assets/cart-menu-logo.png',
  orientation: 'portrait', platforms: ['ios'], userInterfaceStyle: 'light',
  ios: {bundleIdentifier: process.env.EXPO_PUBLIC_BUNDLE_ID || 'com.cartmenu.app', supportsTablet:false, usesAppleSignIn:true, infoPlist:{ITSAppUsesNonExemptEncryption:false}},
  plugins: ['expo-router','expo-apple-authentication','expo-secure-store','expo-sqlite','expo-iap',['expo-camera',{cameraPermission:'Photograph the groceries in your shopping cart.',recordAudioAndroid:false}],['expo-image-picker',{photosPermission:'Choose grocery screenshots or shopping cart photos.',cameraPermission:'Photograph the groceries in your shopping cart.',microphonePermission:false}]],
}
export default config
