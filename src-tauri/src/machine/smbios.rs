//! The firmware's own description of the machine: maker, board, BIOS and the
//! memory sticks. Read from the raw SMBIOS table.

use super::{Board, Stick};

#[derive(Default, Debug, PartialEq)]
pub struct Firmware {
    pub board: Board,
    pub sticks: Vec<Stick>,
    /// places for a stick, filled or not
    pub slots: usize,
    /// the processor's socket, "LGA1700"
    pub socket: Option<String>,
}

struct Entry<'a> {
    kind: u8,
    body: &'a [u8],
    strings: Vec<&'a [u8]>,
}

impl Entry<'_> {
    fn u8(&self, at: usize) -> u8 {
        self.body.get(at).copied().unwrap_or(0)
    }

    fn u16(&self, at: usize) -> u16 {
        self.body.get(at..at + 2).map_or(0, |b| u16::from_le_bytes([b[0], b[1]]))
    }

    fn u32(&self, at: usize) -> u32 {
        self.body.get(at..at + 4).map_or(0, |b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }

    /// The string whose number is stored at `at`, unless the maker left the
    /// field as it came.
    fn text(&self, at: usize) -> Option<String> {
        let n = self.u8(at) as usize;
        let raw = self.strings.get(n.checked_sub(1)?)?;
        let text = String::from_utf8_lossy(raw).trim().to_owned();
        const BLANK: [&str; 9] = [
            "to be filled by o.e.m.",
            "default string",
            "system product name",
            "system manufacturer",
            "system version",
            "not specified",
            "unknown",
            "none",
            "o.e.m.",
        ];
        (!text.is_empty() && !BLANK.contains(&text.to_lowercase().as_str())).then_some(text)
    }
}

fn entries(mut table: &[u8]) -> Vec<Entry<'_>> {
    let mut out = Vec::new();
    while table.len() >= 4 {
        let len = table[1] as usize;
        if len < 4 || len > table.len() {
            break;
        }
        let (body, rest) = table.split_at(len);
        // strings, each ended by a zero, and one more zero after the last
        let Some(end) = rest.windows(2).position(|w| w == [0, 0]) else { break };
        let strings = if end == 0 { Vec::new() } else { rest[..end].split(|&b| b == 0).collect() };
        out.push(Entry { kind: body[0], body, strings });
        if body[0] == 127 {
            break;
        }
        table = &rest[end + 2..];
    }
    out
}

fn memory_type(code: u8) -> Option<&'static str> {
    Some(match code {
        0x12 => "DDR",
        0x13 => "DDR2",
        0x18 => "DDR3",
        0x1a => "DDR4",
        0x1b => "LPDDR",
        0x1c => "LPDDR2",
        0x1d => "LPDDR3",
        0x1e => "LPDDR4",
        0x20 => "HBM",
        0x21 => "HBM2",
        0x22 => "DDR5",
        0x23 => "LPDDR5",
        _ => return None,
    })
}

fn stick(e: &Entry) -> Option<Stick> {
    let bytes = match e.u16(0x0c) {
        0 | 0xffff => return None,
        // too big for the old field
        0x7fff => (e.u32(0x1c) as u64 & 0x7fff_ffff) << 20,
        n if n & 0x8000 != 0 => (n as u64 & 0x7fff) << 10,
        n => (n as u64) << 20,
    };
    let some = |n: u16| (n != 0 && n != 0xffff).then_some(n as u32);
    Some(Stick {
        // boards that call every slot "DIMM 1" tell them apart by the channel
        slot: [e.text(0x10), e.text(0x11)].into_iter().flatten().collect::<Vec<_>>().join(" · "),
        bytes,
        kind: memory_type(e.u8(0x12)).map(str::to_owned),
        // what it runs at; what it is made for when that is not said
        speed: some(e.u16(0x20)).or(some(e.u16(0x15))),
        rated: some(e.u16(0x15)),
        maker: e.text(0x17),
        part: e.text(0x1a),
    })
}

/// `raw` is what `GetSystemFirmwareTable` returns: eight bytes, then the table.
pub fn parse(raw: &[u8]) -> Firmware {
    let mut out = Firmware::default();
    let Some(table) = raw.get(8..) else { return out };
    for e in entries(table) {
        let b = &mut out.board;
        match e.kind {
            0 => {
                b.bios_maker = e.text(0x04);
                b.bios_version = e.text(0x05);
                b.bios_date = e.text(0x08);
            }
            1 => {
                b.system_maker = e.text(0x04);
                b.system_model = e.text(0x05);
            }
            2 if b.model.is_none() => {
                b.maker = e.text(0x04);
                b.model = e.text(0x05);
                b.revision = e.text(0x06);
            }
            4 if out.socket.is_none() => out.socket = e.text(0x04),
            17 => {
                out.slots += 1;
                out.sticks.extend(stick(&e));
            }
            _ => {}
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(kind: u8, body: &[u8], strings: &[&str]) -> Vec<u8> {
        let mut e = vec![kind, body.len() as u8 + 4, 0, 0];
        e.extend(body);
        for s in strings {
            e.extend(s.as_bytes());
            e.push(0);
        }
        if strings.is_empty() {
            e.push(0);
        }
        e.push(0);
        e
    }

    fn table() -> Vec<u8> {
        let mut t = vec![0u8; 8];
        t.extend(entry(1, &[1, 2, 0, 0], &["System manufacturer", "ROG STRIX"]));
        t.extend(entry(2, &[1, 2, 3], &["ASUSTeK COMPUTER INC.", "ROG STRIX Z790", "Rev 1.xx"]));

        let mut big = vec![0u8; 0x24];
        big[0x0c - 4..0x0e - 4].copy_from_slice(&0x7fffu16.to_le_bytes());
        big[0x1c - 4..0x20 - 4].copy_from_slice(&(32u32 * 1024).to_le_bytes());
        big[0x10 - 4] = 1;
        big[0x12 - 4] = 0x22;
        big[0x15 - 4..0x17 - 4].copy_from_slice(&6400u16.to_le_bytes());
        big[0x20 - 4..0x22 - 4].copy_from_slice(&6000u16.to_le_bytes());
        big[0x17 - 4] = 2;
        big[0x1a - 4] = 3;
        t.extend(entry(17, &big, &["DIMM_A2", "Kingston", "KF564C32-32 "]));
        // an empty slot, and a table that says it ends
        t.extend(entry(17, &[0u8; 0x18], &[]));
        t.extend(entry(127, &[], &[]));
        t.extend(entry(17, &big, &["after the end", "x", "y"]));
        t
    }

    #[test]
    fn reads_sticks_and_counts_empty_slots() {
        let f = parse(&table());
        assert_eq!(f.slots, 2);
        assert_eq!(
            f.sticks,
            [Stick {
                slot: "DIMM_A2".into(),
                bytes: 32 << 30,
                kind: Some("DDR5".into()),
                speed: Some(6000),
                rated: Some(6400),
                maker: Some("Kingston".into()),
                part: Some("KF564C32-32".into()),
            }]
        );
    }

    #[test]
    fn a_field_the_maker_left_blank_is_not_shown() {
        let b = parse(&table()).board;
        assert_eq!(b.system_maker, None);
        assert_eq!(b.system_model.as_deref(), Some("ROG STRIX"));
        assert_eq!(b.model.as_deref(), Some("ROG STRIX Z790"));
    }

    #[test]
    fn a_table_cut_short_is_read_as_far_as_it_goes() {
        let t = table();
        for n in 0..t.len() {
            parse(&t[..n]);
        }
        assert_eq!(parse(&[]), Firmware::default());
    }
}
