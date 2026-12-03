Pod::Spec.new do |s|
  s.name = 'CartVision'
  s.version = '1.0.0'
  s.summary = 'On-device text recognition for Cart Menu'
  s.description = s.summary
  s.license = 'UNLICENSED'
  s.author = 'Cart Menu'
  s.homepage = 'https://developer.apple.com/documentation/vision'
  s.platform = :ios, '16.0'
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,swift}'
  s.framework = 'Vision'
end
