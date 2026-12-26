// PCM mono, signed 16-bit little-endian at 16 kHz. Each frame is 20 ms.
const FRAME: usize = 640;
const PAUSE: usize = 60;
const MIN_VOICE: usize = 12;
const MAX_FRAMES: usize = 1500;
const PRE_ROLL: usize = 10;

#[derive(Default)]
pub struct Pauses {
    pcm: Vec<u8>,
    voiced: usize,
    quiet: usize,
    noise: f64,
}

impl Pauses {
    pub fn feed(&mut self, frame: &[u8]) -> Option<Vec<u8>> {
        let power: f64 = frame
            .chunks_exact(2)
            .map(|s| {
                let v = i16::from_le_bytes([s[0], s[1]]) as f64;
                v * v
            })
            .sum();
        let rms = (power / (frame.len() / 2).max(1) as f64).sqrt();
        let active = rms > (self.noise * 3.0).clamp(110.0, 900.0);
        if active {
            self.voiced += 1;
            self.quiet = 0;
        } else {
            self.noise = self.noise * 0.95 + rms * 0.05;
            self.quiet += 1;
        }
        self.pcm.extend_from_slice(frame);
        if self.voiced == 0 {
            let excess = self.pcm.len().saturating_sub(FRAME * PRE_ROLL);
            self.pcm.drain(..excess);
        } else if self.quiet >= PAUSE || self.pcm.len() >= MAX_FRAMES * FRAME {
            return self.finish();
        }
        None
    }

    pub fn finish(&mut self) -> Option<Vec<u8>> {
        let valid = self.voiced >= MIN_VOICE;
        self.voiced = 0;
        self.quiet = 0;
        let pcm = std::mem::take(&mut self.pcm);
        valid.then_some(pcm)
    }
}

pub const FRAME_BYTES: usize = FRAME;

#[cfg(test)]
mod tests {
    use super::*;
    fn repeat(p: &mut Pauses, value: u8, count: usize) -> usize {
        (0..count)
            .filter(|_| p.feed(&[value; FRAME]).is_some())
            .count()
    }
    #[test]
    fn separates_questions_after_silence() {
        let mut p = Pauses::default();
        for _ in 0..2 {
            assert_eq!(repeat(&mut p, 6, 30), 0);
            assert_eq!(repeat(&mut p, 0, 59), 0);
            assert_eq!(repeat(&mut p, 5, 20), 0);
            assert_eq!(repeat(&mut p, 0, 60), 1);
        }
        assert!(p.finish().is_none());
    }
    #[test]
    fn skips_click_and_flushes_last_question() {
        let mut p = Pauses::default();
        repeat(&mut p, 5, 2);
        assert_eq!(repeat(&mut p, 0, 400), 0);
        repeat(&mut p, 3, 20);
        assert!(p.finish().is_some());
    }
    #[test]
    fn bounds_continuous_sound() {
        assert_eq!(repeat(&mut Pauses::default(), 5, MAX_FRAMES), 1);
    }
}
