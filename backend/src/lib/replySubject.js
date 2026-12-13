// "Re: <their subject>", without doubling a "Re:" already there.
function replySubject(originalSubject) {
  const subject = originalSubject || '';
  return subject.toLowerCase().startsWith('re:') ? subject : `Re: ${subject}`;
}

module.exports = { replySubject };
