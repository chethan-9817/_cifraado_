# Run from PowerShell. JDK 25 and Android SDK 36 are required.
param([switch]$NativeOnly)
$ErrorActionPreference = 'Stop'
$env:Path = "$HOME\.cargo\bin;$env:Path"
if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = "$HOME\AppData\Local\Android\Sdk" }
$ndk = "$env:ANDROID_HOME\ndk\28.2.13676358\toolchains\llvm\prebuilt\windows-x86_64\bin"
if (!(Test-Path "$ndk\clang.exe")) { throw 'Install NDK 28.2.13676358 in Android Studio SDK Manager.' }
$targets = @{
    'arm64-v8a' = 'aarch64-linux-android'
    'x86_64' = 'x86_64-linux-android'
}
Push-Location "$PSScriptRoot\..\baseline"
try {
    foreach ($abi in @('arm64-v8a','x86_64')) {
        $target = $targets[$abi]
        $prefix = 'CARGO_TARGET_' + $target.ToUpperInvariant().Replace('-','_')
        Set-Item "Env:${prefix}_LINKER" "$ndk\clang.exe"
        Set-Item "Env:${prefix}_RUSTFLAGS" "-C link-arg=--target=${target}28 -C link-arg=-Wl,-z,max-page-size=16384"
        cargo build --locked --release --lib --target $target
        if ($LASTEXITCODE) { throw "Rust build failed for $abi" }
        $dest = "$PSScriptRoot\src\main\jniLibs\$abi"
        New-Item -ItemType Directory -Force $dest | Out-Null
        Copy-Item "target\$target\release\libcifrado.so" $dest
    }
    if (!$NativeOnly) {
        Set-Location $PSScriptRoot
        # The source repository deliberately omits compiled files.
        $jar = "gradle\wrapper\gradle-wrapper.jar"
        $expected = "497c8c2a7e5031f6aa847f88104aa80a93532ec32ee17bdb8d1d2f67a194a9c7"
        if (!(Test-Path $jar)) {
            $uri = "https://raw.githubusercontent.com/gradle/gradle/v9.6.0/gradle/wrapper/gradle-wrapper.jar"
            $download = Invoke-WebRequest -Uri $uri -UseBasicParsing
            $bytes = $download.RawContentStream.ToArray()
            $hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace("-","")
            if ($hash -ne $expected) { throw "Unexpected Gradle wrapper download" }
            [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot $jar),$bytes)
        }
        if ((Get-FileHash $jar).Hash -ne $expected) { throw "Unexpected Gradle wrapper file" }
        & .\gradlew.bat assembleDebug
        if ($LASTEXITCODE) { throw 'Android build failed' }
    }
} finally {
    Pop-Location
}
