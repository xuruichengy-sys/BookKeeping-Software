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
$base=Join-Path $work 'base.apk'
$ready=Join-Path $work 'aligned.apk'
$final=Join-Path $out 'YiYeZhang-0.3.apk'
Invoke-AndroidStep "$bt/aapt2.exe" link -I $jar --manifest android/AndroidManifest.xml -A $assets -o $base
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
Get-FileHash -LiteralPath $final | Format-List
