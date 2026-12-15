Pod::Spec.new do |s|
  s.name = 'ProgressReel'
  s.version = '1.0.0'
  s.summary = 'Local progress video encoder'
  s.description = 'Creates date-stamped progress reels on this device.'
  s.homepage = 'https://www.calipartner.site'
  s.license = 'Proprietary'
  s.author = 'CaliPartner'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => 'https://github.com/ShibajyotiMaity06/Calipartner-app.git' }
  s.static_framework = true
  s.swift_version = '5.9'
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
