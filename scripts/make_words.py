"""Writes site/words.js: the common-English word list the call builder's spelling fixer
leaves alone. Run once (pip install wordfreq); the output is committed. No guide content."""
from wordfreq import top_n_list

words = [w for w in top_n_list("en", 27000) if w.isalpha() and w.isascii() and len(w) > 1][:25000]
with open("site/words.js", "w") as f:
    f.write("/* 25,000 common English words (from the wordfreq package, scripts/make_words.py).\n"
            " * The call builder's spelling fixer never changes these. Generated: do not edit. */\n")
    f.write('window.COMMON_WORDS = "' + " ".join(words) + '";\n')
print(len(words))
