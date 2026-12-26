require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

Pod::Spec.new do |s|
  s.name         = "NitroMusicKit"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = "https://developer.apple.com/musickit/"
  s.license      = "UNLICENSED"
  s.authors      = "musickit"
  s.platforms    = { :ios => "16.4" }
  s.source       = { :path => "." }

  s.source_files = ["ios/**/*.swift"]
  s.frameworks   = "MusicKit"

  load "nitrogen/generated/ios/NitroMusicKit+autolinking.rb"
  add_nitrogen_files(s)

  install_modules_dependencies(s)
end
