"""Makes the simple plucked-string test tune used by the proof page.
Original notes, generated entirely by this script. Usage: make_test_tune.py out.wav"""
import array, random, sys, wave
RATE = 44100
BEAT = 60 / 90
N = int(RATE * BEAT * 48)            # 48 beats = 32 seconds, loops cleanly
random.seed(7)
mix = [0.0] * N

def pluck(beat, midi, beats, vol):
    freq = 440 * 2 ** ((midi - 69) / 12)
    p = int(RATE / freq)
    buf = [random.uniform(-1, 1) for _ in range(p)]
    for _ in range(2):
        buf = [(buf[i] + buf[i - 1]) / 2 for i in range(p)]
    start = int(beat * BEAT * RATE)
    n = int((beats * BEAT + 1.2) * RATE)
    for i in range(n):
        j = i % p
        v = buf[j]
        buf[j] = 0.4985 * (v + buf[(j + 1) % p])
        tail = min(1.0, (n - i) / 4000)
        mix[(start + i) % N] += v * vol * tail   # wraps, so the loop has no gap

# (midi note, beats); G major pentatonic
melody = [(74,1),(76,1),(79,2),(76,1),(74,1),(71,2),(69,1),(71,1),(74,1.5),(71,.5),(67,2),(69,2),
          (71,1),(74,1),(76,2),(79,1),(81,1),(79,2),(76,1),(74,.5),(76,.5),(71,2),(69,2),(67,2),
          (79,1),(76,1),(74,2),(71,1),(74,1),(69,2),(67,1),(69,1),(71,1),(69,1),(67,4)]
t = 0
for note, d in melody:
    pluck(t % 48, note, d, .42); t += d
for bar, root in enumerate([43, 52, 45, 50, 43, 48, 50, 43, 52, 48, 50, 43]):
    for k, step in enumerate([0, 7, 12, 7]):
        pluck(bar * 4 + k, root + step, 1, .22)

peak = max(abs(x) for x in mix)
out = array.array('h', (int(x / peak * 0.8 * 32767) for x in mix))
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(out.tobytes())
