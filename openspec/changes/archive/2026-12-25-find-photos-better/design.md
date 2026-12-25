## What others do

| Idea | Source | Here |
| --- | --- | --- |
| Compare words with the pictures themselves | [Immich](https://docs.immich.app/features/searching) searches this way, among others with SigLIP 2 | Yes. The vectors are already there |
| Join several rankings by their places | [Reciprocal rank fusion, measured with pictures](https://mixpeek.com/guides/does-combining-two-embedding-models-improve-image-search.md): a small gain | Yes, for the candidates |
| Read filters from the question | [Self-querying retrievers](https://www.elastic.co/search-labs/blog/self-querying-retrievers). The risk is a misread filter that hides the right result | Yes, but with rules instead of a model, and every filter is shown and can be removed |
| Embeddings, then a language model | [Review of the Lifelog Search Challenge](https://arxiv.org/abs/2506.06743) | There since the first version |
| Start from a photo | Common in photo libraries | Yes, "Photos that look like this" |

## The model for words

SigLIP 2 ViT-B/16 looks at the photos for the recognition. The other half of the same model reads words, [in many languages](https://arxiv.org/abs/2502.14786), and both results compare. Another model would mean to look at all photos again.

The words must be [prepared as in the training](https://huggingface.co/docs/transformers/model_doc/siglip2): small letters, no punctuation, always 64 pieces. Otherwise [the results are bad](https://mixpeek.com/guides/why-siglip-2-text-to-image-search-results-are-bad), without any error. The version with 8-bit numbers has 283 MB instead of about 1.1 GB. The photos keep their exact vectors.

## Measurements

200 public photos of COCO with captions by people, in English and [German](https://github.com/adobe-research/Cross-lingual-Test-Dataset-XTD10), on a Raspberry Pi 5 that was busy with other work. This is a small test: it shows the right order of size, not the last percent.

**One sentence, one right photo.** The words were searched in the other four captions of the same photo, which stand for a good description:

| | First | Among 5 | Among 10 |
| --- | --- | --- | --- |
| Look, English question | 86 % | 99 % | 100 % |
| Look, German question | 70 % | 92 % | 97 % |
| Words, English question | 66 % | 92 % | 95 % |
| Words and look together, English | 76 % | 97 % | 99 % |

So the look is the better single ranking. Joining makes the words better, not the look. The candidates for a model are therefore all of them together, as the model decides about the order, and without a model the look answers alone.

**One word, all right photos.** 40 kinds of things that COCO marks, such as "pizza" or "Zug", and 8 that are in no photo, such as "volcano". "Found" is the average over the kinds, "wrong" the number of photos for something that is in none of the 200:

| Limit | Found, English | Wrong | Found, German | Wrong |
| --- | --- | --- | --- | --- |
| 0.05 | 96 % | 13.5 | 91 % | 50.8 |
| **0.07, and 0.6 of the best** | **88 %** | **0.8** | **75 %** | **3.5** |
| 0.09 | 71 % | 0.1 | 47 % | 0.0 |

About 6 of 10 photos above the chosen limit had the thing marked (English), and 5 of 10 for German. The best come first, so the wrong ones are at the end. "A photo of …" before the word made the order worse in both languages, and is left out.

**A photo as the question.** Of all pairs in the test, 2 of 100 are closer than 0.7, so a photo has about 4 others. Among the first 140 photos, these shared a marked thing eight times as often as chance. Hence `MIN_ALIKE`.

**Time and memory.** On the busy Raspberry Pi, the first search took 7 to 10 seconds, as the model is loaded, and each following one 1 to 2 seconds. The model takes about 430 MB. It stays for five minutes after a search and is then given back.

## Decisions

- **No new switch.** The look belongs to "Find animals and things", which stores it already. The settings say so.
- **The worker loads the files**, once somebody has turned the recognition on. A search never waits for a download; until then, it works as before.
- **Conditions by rules.** Dates, stars and names have few forms, and a rule costs no time, no plan and sends nothing. "May" and "march" only count with a year or "in", a season only with a year or "last", and words that remain unclear stay in the question.
- **A name also matches where the user wrote it** in title or keywords, as not every face can be seen.
- **Names stay here.** A name that is a condition is cut out before anything is sent.
- **"Without"** is not understood by the look. Photos that were only found by it are then left out if a model can read descriptions.
- **At most 150 photos** for a question with nothing but conditions, as the library asks for them with an address. The search says how many more there are.
