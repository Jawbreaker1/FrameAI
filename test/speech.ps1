# Windows PowerShell 5.1 + built-in Swedish OneCore voice. UTF-8 input as JSON.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
[void][Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetGenericArguments().Count -eq 1
} | Select-Object -First 1
$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$synth.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object Language -EQ 'sv-SE' | Select-Object -First 1
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
foreach ($line in (ConvertFrom-Json ([Console]::In.ReadToEnd()))) {
  if ($line.StartsWith('@en ')) {
    Add-Type -AssemblyName System.Speech
    $english = [System.Speech.Synthesis.SpeechSynthesizer]::new()
    $buf = [System.IO.MemoryStream]::new()
    try {
      $voice = $english.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq 'en-US' } | Select-Object -First 1
      if (-not $voice) { throw 'No en-US voice' }
      $english.SelectVoice($voice.VoiceInfo.Name)
      $english.SetOutputToWaveStream($buf)
      $english.Speak($line.Substring(4))
      $english.SetOutputToNull()
      [Console]::WriteLine([Convert]::ToBase64String($buf.ToArray()))
    } finally { $english.Dispose(); $buf.Dispose() }
    continue
  }
  $op = $synth.SynthesizeTextToStreamAsync($line)
  $task = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null,@($op))
  $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($task.GetAwaiter().GetResult())
  $buf = New-Object System.IO.MemoryStream
  $stream.CopyTo($buf)
  [Console]::WriteLine([Convert]::ToBase64String($buf.ToArray()))
  $stream.Dispose()
  $buf.Dispose()
}
$synth.Dispose()
