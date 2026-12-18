Pod::Spec.new do |s|
  s.name           = 'BuddyMotion'
  s.version        = '1.0.0'
  s.summary        = "Buddy's iPhone animations on Core Animation, and 120 Hz for React Native's animation loops."
  s.description    = s.summary
  s.license        = 'MIT'
  s.author         = 'Buddy'
  s.homepage       = 'https://github.com/albertc-droid/alc-lifeos'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/albertc-droid/alc-lifeos.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.frameworks = 'QuartzCore', 'UIKit'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
