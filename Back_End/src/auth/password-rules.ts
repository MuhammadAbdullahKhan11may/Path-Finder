import { ValidateBy } from 'class-validator';

/** bcrypt ignores everything after this many bytes. Emoji and Urdu letters take more than one byte each. */
const MAX_BYTES = 72;

/** Frequently used passwords of at least 8 characters, in lower case. Patterns are covered below. */
const COMMON = new Set(
  `password password1 password12 password123 password1234 password@123 password! passw0rd p@ssword p@ssw0rd p@ssw0rd1
  p@ssword1 p@ssword123 pass1234 pass12345 pass@123 pass@1234 mypassword newpassword changeme changeme1 changeme123
  welcome1 welcome12 welcome123 welcome@123 admin123 admin1234 admin@123 administrator letmein1 letmein123 iloveyou
  iloveyou1 iloveyou2 iloveyou123 sunshine sunshine1 princess princess1 football football1 baseball baseball1 basketball
  superman superman1 batman123 pokemon1 pokemon123 dragon123 monkey123 master123 shadow123 michael1 jennifer jordan23
  charlie1 trustno1 starwars whatever computer computer1 internet samsung1 samsung123 google123 facebook facebook1
  qwerty12 qwerty123 qwerty1234 qwerty12345 qwerty123456 qwertyui 1q2w3e4r 1q2w3e4r5t 1qaz2wsx qazwsxedc q1w2e3r4
  q1w2e3r4t5 zaq12wsx asdf1234 asdfghjkl1 zxcvbnm1 zxcvbnm123 abc12345 abcd1234 abcd12345 abcde123 abc123456 a1b2c3d4
  a1234567 a12345678 a123456789 aa123456 aa12345678 123456ab 1234qwer 123qweasd 123456789a 12345678a 147258369 987654321
  11223344 student1 student123 school123 teacher123 pakistan pakistan1 pakistan12 pakistan123 pakistan@123 pakistan786
  allah786 bismillah bismillah786 karachi1 karachi123 lahore123 islamabad islamabad1 cricket1 cricket123 pathfinder
  pathfinder1 pathfinder123`.split(/\s+/),
);
const SEQUENCES = ['01234567890123456789', '98765432109876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm'];

function isCommon(password: string): boolean {
  const p = password.toLowerCase();
  // The pattern matches a short piece repeated throughout, such as 11111111 or abcabcabc.
  return COMMON.has(p) || /^(.{1,4})\1+$/su.test(p) || SEQUENCES.some((s) => s.includes(p));
}

export const FitsBcrypt = () =>
  ValidateBy({
    name: 'fitsBcrypt',
    validator: {
      validate: (value) => typeof value !== 'string' || Buffer.byteLength(value) <= MAX_BYTES,
      defaultMessage: () => 'password is too long. Use a shorter one; emoji and non-English letters count as more than one character',
    },
  });

export const NotCommonPassword = () =>
  ValidateBy({
    name: 'notCommonPassword',
    validator: {
      validate: (value) => typeof value !== 'string' || !isCommon(value),
      defaultMessage: () => 'This password is too easy to guess. Please choose a different one.',
    },
  });
