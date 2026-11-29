// ========================== Cipher Class ==========================

class cipher { // cipher constructor class
	constructor(ciphName, ciphCategory, col_H, col_S, col_L, ciphCharacterSet, ciphValues, diacriticsAsRegular = true, ciphEnabled = false, caseSensitive = false, derivation = null, ignoreDigits = false) {
		this.cipherName = ciphName // cipher name
		this.cipherCategory = ciphCategory // cipher category
		this.H = col_H // hue
		this.S = col_S // saturation
		this.L = col_L // lightness
		this.cArr = ciphCharacterSet // character array
		this.vArr = ciphValues // value array
		this.diacriticsAsRegular = diacriticsAsRegular // if true, characters with diactritic marks have the same value as regular ones
		this.caseSensitive = caseSensitive // capital letters have different values
		this.enabled = ciphEnabled // cipher state on/off
		// Some tables define letters only and treat decimal digits as null input (distinct from mapped zeroes):
		// ignored digits never appear in the breakdown and never split a word or take part in positional weighting.
		this.ignoreDigits = ignoreDigits
		// Optional, display only: a cipher derived from two others says so here ({ from, minus, over }) and the
		// breakdown box can show the working. The values in vArr are the real ones; nothing here changes a result.
		this.derivation = derivation
		this.cp = []; this.cv = []; this.sumArr = [] // cp - character position, cv - character value, sumArr - phrase gematria value

		// A "wheel" cipher substitutes symbols rather than adding numbers, so its
		// values are strings: "12.", "E", "☉". Detected rather than declared,
		// so imported ciphers work without an extra constructor argument.
		this.wheelCipher = false
		for (var wi = 0; wi < ciphValues.length; wi++) {
			if (typeof ciphValues[wi] !== "number") { this.wheelCipher = true; break }
		}
		if (this.wheelCipher) this.buildWheelSequences()
	}

	// Wheel ciphers can map multi-character units ("ch", "sch", "qu"), which a
	// flat cArr cannot express. Those are encoded as a leading sequence length
	// followed by fixed-width groups of codepoints padded with 0, so
	// [2, 99,104, 100,0] means "ch" then "d". A plain one-codepoint-per-value
	// array is left as it is. (NetVoid's wheel engine, ported 2026-11-29.)
	buildWheelSequences() {
		var seqLen = this.cArr[0]
		var body = this.cArr.slice(1)
		this.wheelSeq = []

		if (seqLen >= 1 && seqLen <= 6 && body.length === seqLen * this.vArr.length) {
			for (var i = 0; i < this.vArr.length; i++) {
				var unit = ""
				for (var j = 0; j < seqLen; j++) {
					var cp = body[i * seqLen + j]
					if (cp > 0) unit += String.fromCodePoint(cp) // 0 is padding
				}
				this.wheelSeq.push(unit)
			}
		} else { // not sequence-encoded, one codepoint per value
			for (var k = 0; k < this.cArr.length; k++) {
				this.wheelSeq.push(String.fromCodePoint(this.cArr[k]))
			}
		}

		this.wheelMaxLen = 1
		for (var m = 0; m < this.wheelSeq.length; m++) {
			if (this.wheelSeq[m].length > this.wheelMaxLen) this.wheelMaxLen = this.wheelSeq[m].length
		}
	}

	// The cipher chart draws one column per unit, which is not the same as one
	// column per cArr entry: a sequence-encoded cipher stores a length header
	// and NUL padding that must never be drawn, and its multi-character units
	// ("ch", "sch") span several codepoints. wheelSeq already holds the real
	// units, so charts pair up with vArr the way they always did.
	chartChars() {
		if (this.wheelCipher && this.wheelSeq) return this.wheelSeq
		var out = []
		for (var i = 0; i < this.cArr.length; i++) out.push(String.fromCodePoint(this.cArr[i]))
		return out
	}

	// Greedy longest-match substitution. Longest first so "ch" wins over "c"
	// when both are defined.
	calcWheel(gemPhrase) {
		var out = ""
		var i = 0
		while (i < gemPhrase.length) {
			var hit = -1, len = 0
			for (var L = this.wheelMaxLen; L >= 1; L--) {
				var idx = this.wheelSeq.indexOf(gemPhrase.substr(i, L))
				if (idx > -1) { hit = idx; len = L; break }
			}
			if (hit > -1) {
				out += this.vArr[hit]
				i += len
			} else {
				if (gemPhrase.charAt(i) === " ") out += " " // keep word breaks
				i++
			}
		}
		return out
	}

	calcGematria(gemPhrase) { // calculate gematria of a phrase
		var i, ch_pos, cur_char
		var gemValue = 0
		var n = 0
		
		if (optAllowPhraseComments == true) { gemPhrase = gemPhrase.replace(/\[.+\]/g, '').trim() } // remove [...], leading/trailing spaces
		if (this.diacriticsAsRegular) gemPhrase = gemPhrase.normalize('NFD').replace(/[\u0300-\u036f]/g, "")
		if (this.caseSensitive == false) gemPhrase = gemPhrase.toLowerCase()
		if (this.ignoreDigits) gemPhrase = gemPhrase.replace(/[0-9]/g, "")

		// substitution ciphers return text, so they bypass every numeric path
		// below, including the digit handling at the end
		if (this.wheelCipher) return this.calcWheel(gemPhrase)

		if (optGemSubstitutionMode) { // each character is substituted with a correspondent value
			for (i = 0; i < gemPhrase.length; i++) {
				cur_char = gemPhrase.charCodeAt(i)
				ch_pos = this.cArr.indexOf(cur_char)
				if (ch_pos > -1) { // append value for each found character
					gemValue += this.vArr[ch_pos]
				}
			}
		} else if (optGemMultCharPos) { // multiply each charater value based on character index
			for (i = 0; i < gemPhrase.length; i++) {
				cur_char = gemPhrase.charCodeAt(i)
				ch_pos = this.cArr.indexOf(cur_char)
				if (ch_pos > -1) { // append value for each found character
					n++
					gemValue += this.vArr[ch_pos] * n
				}
			}
		} else if (optGemMultCharPosReverse) { // multiply each charater value (reverse index)
			for (i = gemPhrase.length; i >= 0; i--) {
				cur_char = gemPhrase.charCodeAt(i)
				ch_pos = this.cArr.indexOf(cur_char)
				if (ch_pos > -1) { // append value for each found character
					n++
					gemValue += this.vArr[ch_pos] * n
				}
			}
		}

		if (this.cArr.indexOf(49) == -1) { // if cipher doesn't contain "1"
			if (optNumCalcMethod == 1) { // Full, treat consecutive digits as one number
				var cur_num = ""
				var digitArr = [48,49,50,51,52,53,54,55,56,57] // 0-9
				var nArr = [0,1,2,3,4,5,6,7,8,9]
				for (i = 0; i < gemPhrase.length; i++) {
					cur_char = gemPhrase.charCodeAt(i)
					if (digitArr.indexOf(cur_char) > -1) {
						cur_num += String(nArr[digitArr.indexOf(cur_char)]) // append consecutive digits
					} else if (cur_num.length > 0 && cur_char !== 44) { // exclude comma as number separator
						gemValue += Number(cur_num) // add value of the number
						cur_num = "" // reset
					}
				}
				if (cur_num.length > 0) {
					gemValue += Number(cur_num) // add last number if present
				}
			} else if (optNumCalcMethod == 2) { // Reduced, add each digit separately
				for (i = 0; i < gemPhrase.length; i++) {
					cur_char = gemPhrase.charCodeAt(i)
					if (cur_char > 47 && cur_char < 58) { // 48 to 57, 0-9
						gemValue += cur_char - 48
					}
				}
			}
		}

		return gemValue
	}

	calcBreakdown(gemPhrase) { // character breakdown table
		var i, cIndex, wordSum //
		var lastSpace = true
		var n, nv // n - character for display, nv - charcode for calculation

		 // remove [...], separate brackets, leading/trailing spaces
		if (optAllowPhraseComments == true) { gemPhrase = gemPhrase.replace(/\[.+\]/g, '').replace(/\[/g, '').replace(/\]/g, '').trim() }

		// character positions, character values, current number (if char is a digit)
		this.cp = []; this.cv = []; this.curNum = ""; this.LetterCount = 0

		if (this.wheelCipher) {
			// No per-character grid for a substitution cipher: wordSum starts at 0
			// and would concatenate onto the symbols. The compact line shows the
			// substituted phrase instead, which is the useful readout.
			var src = (this.caseSensitive === false) ? gemPhrase.toLowerCase() : gemPhrase
			if (this.diacriticsAsRegular) src = src.normalize('NFD').replace(/[\u0300-\u036f]/g, "")
			this.LetterCount = src.replace(/\s/g, "").length
			this.WordCount = src.trim().length ? src.trim().split(/\s+/).length : 0
			this.sumArr = [this.calcWheel(src)]
			return
		}

		this.sumArr = []; wordSum = 0
		for (i = 0; i < gemPhrase.length; i++) {

			n = gemPhrase.charCodeAt(i); // get charcode for each character in phrase
			if (this.ignoreDigits && n > 47 && n < 58) continue

			if (this.diacriticsAsRegular) { // if characters with diacritic marks are treated as regular characters
				nv = gemPhrase.substring(i,i+1).normalize('NFD').replace(/[\u0300-\u036f]/g, "")
				// console.log(gemPhrase.substring(i,i+1)+" ("+gemPhrase.substring(i,i+1).charCodeAt(0)+
				// 	") -> "+String.fromCharCode(n).normalize('NFD').replace(/[\u0300-\u036f]/g, "")+" ("+String.fromCharCode(n).normalize('NFD').replace(/[\u0300-\u036f]/g, "").charCodeAt(0)+
				// 	") -> "+String.fromCharCode(n).normalize('NFD').replace(/[\u0300-\u036f]/g, "").toLowerCase()+" -> "+String.fromCharCode(n).normalize('NFD').replace(/[\u0300-\u036f]/g, "").toLowerCase().charCodeAt(0) )
			} else {
				nv = gemPhrase.substring(i,i+1) // formatted charcode (lowercase) - for calculation
				// console.log(gemPhrase.substring(i,i+1)+" ("+gemPhrase.substring(i,i+1).charCodeAt(0)+
				// 	") -> "+String.fromCharCode(n).toLowerCase()+" -> "+String.fromCharCode(n).toLowerCase().charCodeAt(0) )
			}
			if (this.caseSensitive == false) nv = nv.toLowerCase()
			nv = nv.charCodeAt(0)

			if (n > 47 && n < 58 && this.cArr.indexOf(49) == -1) { // 0-9 digits, cipher doesn't contain "1"
				if (optNumCalcMethod == 1) { // Full
					this.curNum = String(this.curNum) + String(n - 48) // append digits
					if (lastSpace == false) {
						this.cp.push(" ")
						this.cv.push(" ")
						this.sumArr.push(wordSum)
						wordSum = 0
						lastSpace = true
					}
				} else if (optNumCalcMethod == 2) { // Reduced
					this.cp.push("num" + String(n - 48))
					this.cv.push(n - 48)
					this.curNum = String(n - 48)
					wordSum += n - 48
					lastSpace = false
				}
				
			} else {
				if (optNumCalcMethod == 1) { // Full
					if (this.curNum.length > 0 & n !== 44) { // character is not "44" comma (digit separator)
						this.cp.push("num" + String(this.curNum), " ")
						this.cv.push(Number(this.curNum), " ")
						this.sumArr.push(Number(this.curNum))
						this.curNum = ""
					}
				}
				
				cIndex = this.cArr.indexOf(nv) // index of current character in phrase inside all character arrays available for current cipher
				if (cIndex > -1) {
					lastSpace = false
					wordSum += this.vArr[cIndex]
					this.cp.push(n)
					this.LetterCount++
					this.cv.push(this.vArr[cIndex])
				} else if (n !== 39 && lastSpace == false) {
					this.sumArr.push(wordSum)
					wordSum = 0
					this.cp.push(" ")
					this.cv.push(" ")
					lastSpace = true
				}
			}
		}
		if (lastSpace == false) {this.sumArr.push(wordSum)} // add number value to phrase gematria
		if (this.curNum !== "") {
			if (optNumCalcMethod == 1) { // Full
				this.cp.push("num" + String(this.curNum))
				this.cv.push(Number(this.curNum))
				this.sumArr.push(Number(this.curNum)) // value of full number
				if (this.sumArr.length > 1) {
					this.cp.push(" ")
					this.cv.push(" ")
				}
			}
		}
		if (this.sumArr.length > 1 && lastSpace == false) {
			this.cp.push(" ")
			this.cv.push(" ")
		}

		this.WordCount = this.sumArr.length // word count

		if (optGemMultCharPos) { // multiply each charater value based on character index
			this.sumArr = [] // clear word sums
			wordSum = 0
			n = 0 // vaild character index (defined in cipher)
			for (i = 0; i < this.cp.length; i++) {
				if (typeof(this.cp[i]) == "number") { // character value, not "numXX"
					n++
					this.cv[i] *= n // multiply character value by position
					wordSum += this.cv[i]
				} else if (this.cp[i] == " ") { // space
					this.sumArr.push(wordSum)
					wordSum = 0 // reset
				} else if (typeof(this.cp[i]) == "string") { // numerical value "numXX"
					this.sumArr.push(this.cv[i]) // push number itself
					wordSum = 0 // reset
				}
			}
			if (wordSum !== 0) this.sumArr.push(wordSum) // last word value
		} else if (optGemMultCharPosReverse) { // multiply each charater value (reverse index)
			this.sumArr = [] // clear word sums
			wordSum = 0
			n = 0 // vaild character index (defined in cipher)
			var count = this.cp.length-1 // array index is one less
			if (this.cp[this.cp.length - 1] == " ") count = this.cp.length-2 // exclude last character if a space

			for (i = count; i >= 0; i--) {
				if (typeof(this.cp[i]) == "number") { // character value, not "numXX"
					n++
					this.cv[i] *= n // multiply character value by position
					wordSum += this.cv[i]
				} else if (this.cp[i] == " ") { // space
					this.sumArr.unshift(wordSum) // insert in the beginning of array
					wordSum = 0 // reset
				} else if (typeof(this.cp[i]) == "string") { // numerical value "numXX"
					this.sumArr.unshift(this.cv[i]) // number itself
					wordSum = 0 // reset
				}
			}
			if (wordSum !== 0) this.sumArr.unshift(wordSum) // last word value
		}
	}

}
// ================= Cipher import (parsed, never eval'd) =================
// Exported cipher files (exportCiphers / exportCiphersDB), the localStorage settings copy and
// pasted "// ciphers.js" files carry each cipher as `new cipher(<args>)`. The <args> text is
// JSON-compatible by construction of the exporter: "name","category",H,S,L,[charcodes],[values],
// diacriticsAsRegular,enabled,caseSensitive. It used to be eval()'d — imported files and the
// localStorage copy (which any XSS could have written) could execute code. Now it is parsed and
// shape-checked; anything that is not exactly a cipher argument list is rejected (null).
function parseCipherArgs(argStr) {
	var args
	try { args = JSON.parse("[" + argStr + "]") } catch (e) { return null }
	if (!Array.isArray(args) || args.length < 7 || args.length > 12) return null // 11, 12 = derivation (ignored), ignoreDigits
	var isIntArr = function (a) { return Array.isArray(a) && a.every(function (x) { return Number.isInteger(x) }) }
	var isValArr = function (a) { return Array.isArray(a) && a.every(function (x) { return (typeof x === "number" && isFinite(x)) || typeof x === "string" }) } // numbers, or strings for a wheel (symbol) cipher
	var isBoolOrAbsent = function (b) { return b === undefined || typeof b === "boolean" }
	if (typeof args[0] !== "string" || typeof args[1] !== "string") return null // name, category
	if (![2, 3, 4].every(function (i) { return typeof args[i] === "number" && isFinite(args[i]) })) return null // H, S, L
	// a sequence-encoded wheel cipher (multi-letter units) stores a length header + fixed-width codepoint groups, so its
	// character array is longer than its value array: [seqLen, ...seqLen codepoints per value]
	var isWheel = args[6].some(function (x) { return typeof x === "string" })
	var seqLen = args[5][0]
	var lengthsOk = args[5].length === args[6].length ||
		(isWheel && Number.isInteger(seqLen) && seqLen >= 1 && seqLen <= 6 && args[5].length === 1 + seqLen * args[6].length)
	if (!isIntArr(args[5]) || !isValArr(args[6]) || !lengthsOk) return null // charcodes, values
	if (args[5].length === 0) return null // a cipher with no characters divides by zero in the chart renderer
	if (![7, 8, 9].every(function (i) { return isBoolOrAbsent(args[i]) })) return null // flags (constructor defaults apply when absent)
	if (args[10] !== undefined && args[10] !== null && typeof args[10] !== "object") return null // derivation placeholder
	if (!isBoolOrAbsent(args[11])) return null // ignoreDigits
	// wheel values are drawn into the page (the strip, the breakdown line, the tables) — the one door every imported
	// cipher comes through takes the markup-breaking characters out, rather than trusting every sink to escape
	for (var k = 0; k < args[6].length; k++) if (typeof args[6][k] === "string") args[6][k] = cipherSafeText(args[6][k])
	return args
}

// Strips < > " ` and defuses an & that would spell an entity (&quot; → ＆quot;); a lone & stays ("Sun & Moon").
function cipherSafeText(s) {
	return String(s).replace(/[<>"`]/g, "").replace(/&(?=#?[a-z0-9]+;?)/gi, "\uFF06")
}

function cipherFromExport(argStr) { // → a cipher, or null when the text is not a well-formed cipher argument list
	var a = parseCipherArgs(argStr)
	if (a === null) return null
	return new cipher(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], null, a[11]) // derivation is shipped, never imported
}
