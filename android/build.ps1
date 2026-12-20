param(
  [string]$Jdk = '.android-tools/jdk-21.0.2',
  [string]$Tools = '.android-tools/android-15',
  [string]$Platform = '.android-tools/android-35/android.jar'
)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot)
$bin=Join-Path (Resolve-Path $Jdk) 'bin'
$bt=(Resolve-Path $Tools).Path
$jar=Resolve-Path $Platform -Relative
function Invoke-AndroidStep([string]$program){
  & $program @args
  if($LASTEXITCODE){throw "Build failed at $program"}
}
Invoke-AndroidStep node build.cjs
$out='.android-output'
$work=Join-Path $out ([guid]::NewGuid().ToString('N'))
$assets=Join-Path $work 'assets'
$classes=Join-Path $work 'classes'
New-Item -ItemType Directory -Path $assets,$classes -Force | Out-Null
Copy-Item -LiteralPath index.html -Destination $assets
# Keep host-side test classes out of the APK.
$tests=Join-Path $work 'tests'
New-Item -ItemType Directory -Path $tests | Out-Null
Invoke-AndroidStep "$bin/javac.exe" -encoding UTF-8 -d $tests android/BookFile.java tests/native/BookFileTest.java
Invoke-AndroidStep "$bin/java.exe" -cp $tests app.yiyezhang.prototype.BookFileTest $tests
$base=Join-Path $work 'base.apk'
$ready=Join-Path $work 'aligned.apk'
[xml]$manifest=Get-Content -LiteralPath android/AndroidManifest.xml -Encoding UTF8 -Raw
$version=$manifest.manifest.GetAttribute('versionName','http://schemas.android.com/apk/res/android')
if($version -notmatch '^[0-9]+\.[0-9]+(\.[0-9]+)?$'){throw 'Invalid version name'}
$final=Join-Path $out "YiYeZhang-$version.apk"
$resources=Join-Path $work 'resources.zip'
Invoke-AndroidStep "$bt/aapt2.exe" compile --dir android/res -o $resources
Invoke-AndroidStep "$bt/aapt2.exe" link -I $jar --manifest android/AndroidManifest.xml -A $assets -o $base $resources
Invoke-AndroidStep "$bin/javac.exe" -encoding UTF-8 -source 8 -target 8 -bootclasspath "$bt/core-lambda-stubs.jar;$jar" "-J-Duser.language=en" "-Xlint:-options" -d $classes android/MainActivity.java android/DeviceVault.java android/BookFile.java
Invoke-AndroidStep "$bin/jar.exe" "-J-Djava.io.tmpdir=$work" cf "$work/code.jar" -C $classes .
Invoke-AndroidStep "$bin/java.exe" -cp "$bt/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib $jar --output $work "$work/code.jar"
Invoke-AndroidStep "$bin/jar.exe" "-J-Djava.io.tmpdir=$work" uf $base -C $work classes.dex
Invoke-AndroidStep "$bt/zipalign.exe" -f 4 $base $ready
$store=Join-Path $out 'local-test.jks'
$pass=Join-Path $out 'signing.local'
if(!(Test-Path -LiteralPath $store)){
  [IO.File]::WriteAllText($pass,[guid]::NewGuid().ToString('N'))
  Invoke-AndroidStep "$bin/keytool.exe" -genkeypair -keystore $store "-storepass:file" $pass "-keypass:file" $pass -alias prototype -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=YiYeZhang Local Test'
}
Invoke-AndroidStep "$bin/java.exe" -jar "$bt/lib/apksigner.jar" sign --ks $store --ks-pass "file:$pass" --out $final $ready
Invoke-AndroidStep "$bin/java.exe" -jar "$bt/lib/apksigner.jar" verify --verbose $final
Invoke-AndroidStep "$bt/zipalign.exe" -c 4 $final
$zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path $final))
try {
  $names=$zip.Entries.FullName
  $extra=@($names | Where-Object {$_ -like 'assets/*' -and $_ -ne 'assets/index.html'})
  if($extra.Count -or $names -notcontains 'classes.dex' -or $names -notcontains 'resources.arsc'){throw 'Unexpected APK contents'}
  $reader=[IO.StreamReader]::new($zip.GetEntry('assets/index.html').Open())
  try {
    if($reader.ReadToEnd() -cne [IO.File]::ReadAllText((Resolve-Path index.html))){throw 'APK does not contain current index.html'}
  } finally {$reader.Dispose()}
} finally {$zip.Dispose()}
Get-FileHash -LiteralPath $final | Format-List
