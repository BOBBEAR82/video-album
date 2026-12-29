"""Prepares downloaded music for the app: trims silence, evens out the volume, keeps
at most 130 seconds (long music would fill the phone's memory), and saves small files.
Usage: prepare_music.py <original file> <name in docs/music> [second to start from]    Needs macOS (afconvert)."""
import array, math, pathlib, subprocess, sys, tempfile, wave
RATE, LONGEST, FADE, LOUDNESS = 48000, 130, 4, -20
source, name = sys.argv[1:3]
start = float(sys.argv[3]) if len(sys.argv) > 3 else 0
out = pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'music' / f'{name}.m4a'
with tempfile.TemporaryDirectory() as folder:
    a, b = folder + '/a.wav', folder + '/b.wav'
    subprocess.run(['afconvert', '-f', 'WAVE', '-d', f'LEI16@{RATE}', '-c', '2', source, a], check=True)
    with wave.open(a) as w: s = array.array('h', w.readframes(w.getnframes()))
    block = RATE // 50 * 2
    loud = [i for i in range(0, len(s), block) if max(map(abs, s[i:i + block])) > 200]
    s = s[loud[0] + int(start * RATE) * 2:loud[-1] + block]
    cut = len(s) > LONGEST * RATE * 2
    s = s[:LONGEST * RATE * 2]
    level = 20 * math.log10(math.sqrt(sum(x * x for x in s[::7]) / len(s[::7])) / 32768)
    peak = 20 * math.log10(max(max(s), -min(s)) / 32768)
    gain = min(LOUDNESS - level, 6 - peak)
    g = 10 ** (gain / 20)
    # Turn down only the loudest moments, smoothly, so quiet music can be raised without distortion.
    step, top = RATE // 200 * 2, 32768 * 10 ** (-3.5 / 20)  # saving as AAC can add a few dB
    need = [min(1, top / max(1, g * max(map(abs, s[i:i + step])))) for i in range(0, len(s), step)]
    low = [min(need[max(0, i - 6):i + 7]) for i in range(len(need))]
    turn = [sum(low[max(0, i - 5):i + 6]) / len(low[max(0, i - 5):i + 6]) for i in range(len(low))] + [1]
    for b0 in range(len(need)):
        p, q = turn[b0], turn[b0 + 1] if b0 + 1 < len(need) else turn[b0]
        for i in range(b0 * step, min(len(s), (b0 + 1) * step)):
            s[i] = max(-32768, min(32767, int(s[i] * g * (p + (q - p) * (i - b0 * step) / step))))
    if cut:
        n = FADE * RATE * 2
        for i in range(1, n + 1): s[-i] = int(s[-i] * math.sin(math.pi / 2 * i / n))
    with wave.open(b, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(s.tobytes())
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '128000', b, str(out)], check=True)
print(f'{name}: {pathlib.Path(source).stem}, {len(s) / RATE / 2:.0f}s{" (shortened)" if cut else ""}, volume {gain:+.1f} dB, now {level + gain:.1f}, {out.stat().st_size / 1e6:.1f} MB')
