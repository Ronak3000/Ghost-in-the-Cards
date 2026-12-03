# Requirements Document

## Introduction

Ghost in the Cards is a small browser app for the Kiroween 2026 Resurrection category. It revives the punch card as a paper programming interface for coding clubs and classrooms that share one computer. A student shades instructions on a printable worksheet. The app reads the card from an uploaded photo or from bundled sample images, and later also from a webcam snapshot. A ghost then executes the program in a haunted maze. A debugger links every executed step, including a collision, to the student's actual mark on the photographed card.

The defining moment: scan paper, watch the ghost hit a wall, see the responsible pencil mark highlighted on the photograph, change one mark on paper, rescan, and watch the ghost escape.

A judge can complete this entire sequence without a printer or a camera, using two bundled images of the same card photographed before and after changing one row. Both images pass through the same real Decoder as any uploaded photo.

The app is built with React, TypeScript, Vite, browser Canvas, and Vitest. It processes images locally, needs no account, backend, API key, or paid service, and deploys to Vercel as a static site.

### Milestones

Requirements are grouped by implementation milestone. Requirement numbers are stable identifiers and are not always in document order, because Requirements 3 and 21 sit in Milestone 4. Milestone 1 is the first implementation target. Its purpose is to test the riskiest part (reading a real card from a real photo) before any automatic detection, webcam work, or interface polish. The first working scan-to-debug loop is complete at the end of Milestone 3, using the manually aligned upload path. Automatic corner-marker alignment and webcam capture are scheduled after that loop works.

| Milestone | Requirements | Outcome |
|---|---|---|
| Milestone 1: Manual-aligned scanner prototype | 1 (Card only), 2, 4, 5, 6, 7 | One real uploaded photo, aligned by the Corner_Tap_Fallback, decoded correctly, with accurate mark overlays on the original photo in the Diagnostic_Screen. The bundled sample images use the same Decoder and the same manual alignment. |
| Milestone 2: Interpreter and Level | 8 to 11 (including the worksheet maze content in 1 and 10) | A tested interpreter, execution trace, the fixed maze with both demo outcomes, and the printed maze and exercise on the worksheet. |
| Milestone 3: Desk Interface and Debugger | 12 to 15 | The haunted classroom desk with Run, Step, Reset, animation, trace-to-photo collision debugging, rescan, and the bundled before-and-after demo. |
| Milestone 4: Automatic alignment and webcam | 3, 21 | Automatic Corner_Marker alignment and webcam snapshot capture, added after the scan-to-debug loop works. |
| Milestone 5: Quality, Accessibility, and Packaging | 16 to 20 | Accessibility, print stylesheet, tests, documentation, license, deployment, and Kiro artifacts. |

Milestone 2 and later work starts only after Milestone 1 is accepted. Milestone 4 work starts only after Milestone 3 is accepted. Criteria 3.9 to 3.12 harden the automatic detector that already exists in the app and were pulled forward into Milestone 1 at the developer's request, while the rest of Requirement 3 stays in Milestone 4.

## Glossary

- **App**: The Ghost in the Cards browser application.
- **Card**: The printable black-and-white paper template with six rows of four choices.
- **Worksheet**: The single printable page that contains the Card and, outside the Scan_Area, the printed maze, the Ghost start information, and the Predict_Run_Fix exercise.
- **Scan_Area**: The area of the Worksheet bounded by the outer edges of the four Corner_Markers. All sampled regions lie inside the Scan_Area.
- **Card_Layout**: The single layout definition that gives the Worksheet coordinates of every row, choice region, corner marker, top indicator, text area, and the Scan_Area. The Card_Layout is used by the Card_Printer, the Decoder, and the Highlighter.
- **Card_Printer**: The component that renders the Worksheet from the Card_Layout and the Maze for screen and print.
- **Card_Coordinates**: A coordinate system defined by the Card_Layout, independent of any photograph. The unit and origin are defined in the steering document.
- **Choice**: One of four shadeable regions in a row: Forward, Turn_Left, Turn_Right, or Repeat_Previous.
- **Answer_Grid**: The rectangle bounded by the outer edges of the 24 Choice regions, from the top-left corner of the row 1 Forward Choice to the bottom-right corner of the row 6 Repeat_Previous Choice, in Card_Coordinates.
- **Mark**: Pencil shading inside a Choice region.
- **Corner_Marker**: One of four printed alignment markers, one at each corner of the Card.
- **Top_Indicator**: A printed element that shows which edge of the Card is the top.
- **Input_Source**: One of photo upload, bundled sample image, or (from Milestone 4) webcam snapshot.
- **Decoder**: The single component that converts an image from any Input_Source into a Decoded_Card.
- **Aligner**: The part of the Decoder that computes the mapping between Card_Coordinates and original photograph pixels, using four manually tapped corners (Milestones 1 to 3) or detected Corner_Markers (from Milestone 4).
- **Corner_Tap_Fallback**: The mode in which the user taps the four Card corners in a labeled order. It is the only alignment mode in Milestones 1 to 3 and remains available in every later milestone.
- **Decoded_Card**: The Decoder output: for each of the six rows, a Row_State, the selected Instruction if any, each Choice's classification (marked, blank, or uncertain), the Primary_Problem and Secondary_Problems of the row if any, plus the alignment mapping, and the Program only when the whole card is valid.
- **Row_State**: The single state of a row. One of valid, blank, uncertain_mark, multiple_marks, marked_after_blank, or repeat_without_action. For a row with problems, the Row_State equals the type of the row's Primary_Problem.
- **Row_Classification**: For a Decoded_Card, the Row_State of every row together with the marked, blank, or uncertain classification of every Choice.
- **Row_Content**: For a Decoded_Card, the per-row Row_State, the per-row decoded Instruction, and the marked, blank, or uncertain classification of every Choice. Row_Content excludes the alignment mapping, so two photographs of the same physical Card can have identical Row_Content and different alignment mappings.
- **Alignment_Inputs**: The four corners given to the Aligner, either tapped by the user or detected as Corner_Markers, in original photograph pixels.
- **Corner_Validation**: The check applied to the four tapped or detected corners, before the Aligner or the Decoder runs, that rejects duplicate corners, nearly collinear corners, crossed selections, ordering mismatches with the labeled order top-left, top-right, bottom-right, bottom-left, and a clockwise sequence that starts at the wrong corner. Its numeric thresholds are assumptions and are listed in Requirement 4.
- **Provisional_Mapping**: The mapping from Card_Coordinates to original photograph pixels that Corner_Validation computes from four tapped corners that passed the geometry checks, solely to sample the Top_Indicator. It is not produced by the Aligner and is discarded after the check.
- **Working_Image**: A downscaled copy of the original photograph that the Decoder MAY use for decoding. The original photograph is never replaced by it.
- **Scale_Factor**: The explicit ratio between Working_Image pixels and original photograph pixels, used to convert every coordinate between the two.
- **Corner_Rejection**: The outcome of Corner_Validation when the four tapped corners fail any check.
- **Instruction**: One of Forward, Turn_Left, Turn_Right, or Repeat_Previous.
- **Program**: The ordered list of Instructions, one for each row before the first blank row, that the Decoder creates only when the whole card is valid and that the Interpreter executes. When the card is not valid, no Program exists. A partial Program is never created.
- **Card_Reading_Problem**: A condition of one row that prevents execution. The types are uncertain_mark, multiple_marks, marked_after_blank, and repeat_without_action. A row can satisfy several conditions at once. The Decoder reports exactly one Primary_Problem per row and keeps the other applicable conditions as Secondary_Problems.
- **Primary_Problem**: The one Card_Reading_Problem reported for a row, chosen by the Problem_Precedence.
- **Secondary_Problems**: The ordered list of the other Card_Reading_Problem types that apply to the same row, kept in the Decoded_Card in Problem_Precedence order.
- **Problem_Precedence**: The fixed order in which the applicable conditions of a row are ranked: (1) uncertain_mark, (2) multiple_marks, (3) marked_after_blank, (4) repeat_without_action. The first applicable condition in this order is the Primary_Problem.
- **Diagnostic_Screen**: The Milestone 1 screen that shows the original image with an outline over each recognized Mark and each Choice region.
- **Highlighter**: The component that draws outlines and highlights on the original photograph by mapping Card_Coordinates through the Aligner mapping.
- **Ground_Truth_Position**: A known position, in original photograph pixels, of a Choice region corner or center. For generated images it comes from the generating transform. For a real photograph it is annotated by hand and stored with the test.
- **Alignment_Tolerance**: The maximum allowed distance between a Highlighter-drawn position and its Ground_Truth_Position, set at 5 percent of that Choice region's Ground_Truth width in original photograph pixels.
- **Interpreter**: The component that executes a Program against the Maze and produces an Execution_Trace.
- **Maze**: The fixed level: a grid with zero-based (column, row) coordinates, walls, open floor, a start tile with a start heading, and an exit tile.
- **Ghost**: The player character, which has a position and a heading (north, east, south, west).
- **Step_Record**: One entry in the Execution_Trace holding the source row, the row that supplied the action (for repeats), position and heading before and after, attempted tile, and outcome.
- **Outcome**: One of moved, turned, collision, or exit_reached.
- **Execution_Trace**: The ordered list of Step_Records produced by one run of a Program.
- **Debugger**: The panel that shows the current Step_Record and links it to the Mark on the photograph and the tile in the Maze.
- **Desk_View**: The main view with the photographed Card on one side and the Maze on the other.
- **Sample_Card**: The bundled "before" image: the Card with rows 1 to 3 marked Forward, Repeat_Previous, Forward. During development it is a generated fixture. Before submission the developer replaces it with a real photograph.
- **Corrected_Card**: The bundled "after" image: the same Card as the Sample_Card with only row 2 changed to Turn_Right. During development it is a generated fixture. Before submission the developer replaces it with a real photograph of the same physical card.
- **Demo_Card_Pair**: The Sample_Card and the Corrected_Card, stored as two separate replaceable image files.
- **Predict_Run_Fix**: A short printed three-step exercise on the Worksheet: predict where the Ghost stops, run the scanned Program, and fix one mark and rescan.
- **Steering_Document**: A Kiro steering file in `.kiro/steering/` covering the card format, coordinate conventions, accessibility, and the single-decoder rule.
- **Test_Hook**: A Kiro hook in `.kiro/hooks/` that runs the relevant tests when Decoder or Interpreter source files change.
- **Build_Notes**: A short file recording actual decisions, commands, results, and failures during the build.

## Requirements

## Milestone 1: Manual-aligned Scanner Prototype

### Requirement 1: Printable Card Template (Milestone 1; worksheet content in Milestone 2)

**User Story:** As a student, I want a clean printable worksheet, so that I can shade instructions on paper and see the maze I am programming.

#### Acceptance Criteria

1. THE Card_Printer SHALL render a Card with six numbered rows.
2. THE Card_Printer SHALL render four Choices per row, labeled Forward, Turn Left, Turn Right, and Repeat Previous, in the same left-to-right order in every row.
3. THE Card_Printer SHALL render four Corner_Markers, one at each corner of the Card.
4. THE Card_Printer SHALL render a Top_Indicator that is visibly distinct from the Corner_Markers.
5. THE Card_Printer SHALL render a short worked example that shows one shaded row and its meaning.
6. THE Card_Printer SHALL place all text outside every Choice region.
7. THE Card_Printer SHALL render the Card using only black and white.
8. THE Card_Printer SHALL render the complete Worksheet at a size that fits within the printable area of both A4 and US Letter paper without scaling beyond the page.
9. THE Card_Printer, THE Decoder, and THE Highlighter SHALL read all region positions from the Card_Layout and SHALL NOT define region positions elsewhere.
10. WHERE a test compares the printed Card to the Card_Layout, THE Card_Printer SHALL produce Choice regions whose positions equal the Card_Layout positions.
11. THE Card_Layout SHALL define the Scan_Area as the area bounded by the outer edges of the four Corner_Markers.
12. THE Card_Printer SHALL place every Worksheet element other than the Card (the printed maze, the Ghost start information, and the Predict_Run_Fix exercise) outside the Scan_Area and outside every sampled region.

### Requirement 2: Photo Upload Input (Milestone 1)

**User Story:** As a student, I want to upload a photo of my card, so that the app can read my program.

#### Acceptance Criteria

1. WHEN the user selects an image file in JPEG, PNG, or WebP format, THE App SHALL load the image and pass the original pixels to the Decoder, which MAY decode from a Working_Image under criterion 2.6.
2. IF the selected file is not a decodable image, THEN THE App SHALL display a message that names the problem and offers photo upload and "Try a sample card" options.
3. THE App SHALL process the image entirely in the browser and SHALL make no network request containing image data.
4. THE App SHALL keep the original photograph unmodified for display and highlighting.
5. THE App SHALL display the original photograph, and THE Highlighter SHALL draw overlays on it, at the full resolution of the original photograph.
6. WHERE the Decoder decodes from a Working_Image, THE App SHALL convert every coordinate between the Working_Image and the original photograph through one explicit Scale_Factor, converting tapped or detected corners from original photograph pixels to Working_Image pixels before decoding and the alignment mapping and every region from Working_Image pixels to original photograph pixels afterwards, so that every overlay lands on the original photograph within the Alignment_Tolerance.

## Milestone 4: Automatic Alignment and Webcam

### Requirement 3: Automatic Card Alignment (Milestone 4)

**User Story:** As a student, I want the app to find my card automatically, so that I do not need to line it up precisely.

#### Acceptance Criteria

1. WHEN an image is submitted to the Decoder, THE Aligner SHALL attempt to locate the four Corner_Markers and compute a mapping between Card_Coordinates and original photograph pixels.
2. THE Aligner SHALL preserve the inverse mapping so that any Card_Coordinates point can be drawn at the corresponding location on the original photograph.
3. WHEN the Card appears rotated by any angle up to 30 degrees in the photograph, THE Decoder SHALL produce the same decoded Instructions and the same Row_Classification as for the untransformed image of the same Card.
4. WHEN the Card appears with perspective distortion equivalent to a camera tilted up to 25 degrees from the card normal, THE Decoder SHALL produce the same decoded Instructions and the same Row_Classification as for the untransformed image of the same Card.
5. WHEN the photograph contains a brightness gradient that varies by up to 40 percent across the Card, THE Decoder SHALL produce the same decoded Instructions and the same Row_Classification as for the evenly lit image of the same Card.
6. WHEN the Top_Indicator appears at a different edge of the photograph, THE Aligner SHALL orient the Card so that Card_Coordinates match the printed orientation.
7. IF the Aligner cannot locate all four Corner_Markers, THEN THE App SHALL display a message stating that the corners were not found and SHALL offer the Corner_Tap_Fallback, except that criterion 3.9 sets the primary recovery action when a Corner_Marker is cut off by the edge of the photograph.
8. WHEN the Aligner computes a mapping from detected Corner_Markers for a photograph that has Ground_Truth_Positions, THE Highlighter SHALL place the four corners and the center of every Choice region within the Alignment_Tolerance of their Ground_Truth_Positions.
9. IF automatic alignment finds that a Corner_Marker is cut off by the edge of the photograph, THEN THE App SHALL display one plain-language message that names the cut-off corner when automatic alignment can determine which corner is cut off, and SHALL present exactly one primary recovery action: take or choose another photograph with all four Corner_Markers in view. The message SHALL NOT ask the user to tap a Corner_Marker that is not in the photograph.
10. IF automatic alignment cannot locate all four Corner_Markers for any reason other than a Corner_Marker cut off by the edge of the photograph under criterion 3.9, THEN THE App SHALL display one plain-language message and SHALL present exactly one primary recovery action: the Corner_Tap_Fallback.
11. THE Aligner SHALL NOT use a dark region that touches the edge of the photograph as a Corner_Marker, so that a partly cut-off Corner_Marker never produces an automatic alignment.
12. WHEN the same Card is photographed at a different resolution (assumed range: 400 to 4032 pixels on the longer side), turned by a quarter turn, or under dim, uneven light (assumed: unprinted paper as dark as 45 percent of white, combined with the 40 percent brightness gradient of criterion 3.5), THE Aligner SHALL locate the four Corner_Markers in printed orientation and THE Decoder SHALL produce the same Row_Content as for the untransformed photograph.

### Requirement 4: Corner Tap Fallback (Milestone 1)

**User Story:** As a student, I want to tap the four corners myself, so that I can read the card when automatic alignment is unavailable or fails.

#### Acceptance Criteria

1. THE App SHALL make the Corner_Tap_Fallback available for every image from every Input_Source, including when automatic alignment is available and succeeds.
2. WHILE the Corner_Tap_Fallback is active, THE App SHALL prompt for the corners in a fixed labeled order: top-left, top-right, bottom-right, bottom-left.
3. WHILE the Corner_Tap_Fallback is active, THE App SHALL display the label of the next expected corner and the count of corners tapped.
4. WHEN the user taps or clicks a location on the image, THE App SHALL record that location, in original photograph pixels, as the next corner.
5. WHEN four corners have been recorded, THE App SHALL apply Corner_Validation to the four corners before the Aligner or the Decoder runs, and WHEN the four corners pass every Corner_Validation check, including the Top_Indicator check in criterion 4.19, THE Aligner SHALL, subject to criterion 4.23, compute the mapping from the recorded corners and THE Decoder SHALL produce a Decoded_Card.
6. WHEN the user chooses to undo or restart, THE App SHALL discard the most recent corner or all corners respectively.
7. THE App SHALL allow every Corner_Tap_Fallback action to be performed with the keyboard as well as with a pointer or touch.
8. WHEN the Decoder uses tapped corners, THE Decoder SHALL apply the same classification logic as for detected Corner_Markers.
9. WHEN the Card appears rotated by up to 30 degrees, with perspective distortion equivalent to a camera tilt of up to 25 degrees, or under a brightness gradient of up to 40 percent across the Card, and the four corners are tapped at the Card corners, THE Decoder SHALL produce the same decoded Instructions and the same Row_Classification as for the untransformed image of the same Card.
10. IF any two of the four corners are identical or lie within 2 percent of the shorter side of the photograph of each other (assumed threshold), THEN THE App SHALL reject the selection as a Corner_Rejection and SHALL name the problem as duplicate corners.
11. IF any three of the four corners form a triangle with an area below 1 percent of the photograph area (assumed threshold), or the quadrilateral formed in the labeled order has any interior angle below 20 degrees or above 160 degrees (assumed thresholds), THEN THE App SHALL reject the selection as a Corner_Rejection and SHALL name the problem as nearly collinear corners.
12. IF the edge from top-left to top-right crosses the edge from bottom-right to bottom-left, or the edge from top-right to bottom-right crosses the edge from bottom-left to top-left, THEN THE App SHALL reject the selection as a Corner_Rejection and SHALL name the problem as crossed corners.
13. IF the four corners are not convex in the labeled order top-left, top-right, bottom-right, bottom-left, so that the turn at any corner is not clockwise on the displayed photograph, THEN THE App SHALL reject the selection as a Corner_Rejection and SHALL name the problem as corners tapped out of order.
14. WHEN more than one Corner_Validation check fails, THE App SHALL report the first failed check in the order duplicate corners, nearly collinear corners, crossed corners, corners tapped out of order, corners started at the wrong corner.
15. WHEN a Corner_Rejection occurs, THE App SHALL NOT invoke the Aligner, SHALL NOT invoke the Decoder, SHALL NOT produce a Decoded_Card, and SHALL NOT start the Interpreter.
16. WHEN a Corner_Rejection occurs, THE App SHALL display a plain-language retry message that names the problem and states how to retry, and SHALL keep the original photograph displayed and unmodified.
17. WHEN a Corner_Rejection occurs, THE App SHALL let the user undo the most recent corner or restart, and SHALL allow the retry to be performed with the keyboard as well as with a pointer or touch.
18. WHEN the user taps the same location twice, or taps two corners at the same point, THE App SHALL reject the selection as duplicate corners under criterion 4.10, SHALL NOT invoke the Decoder, and SHALL keep the photograph displayed and unmodified.
19. WHEN the four corners pass the checks in criteria 4.10 to 4.13, THE App SHALL compute a Provisional_Mapping from the corners and SHALL sample, in the original photograph through the Provisional_Mapping, the Card_Layout Top_Indicator region on each of the four Card edges (the edge between the tapped top-left and top-right corners, top-right and bottom-right, bottom-right and bottom-left, and bottom-left and top-left), without classifying any Choice, so that the App identifies the edge along which the printed Top_Indicator lies. The App SHALL treat an edge as carrying the Top_Indicator WHEN its sampled region has at least 50 percent dark pixels and at least 25 percentage points more dark pixels than each other edge region (assumed thresholds).
20. IF the Top_Indicator is found along an edge other than the edge between the tapped top-left and top-right corners, THEN THE App SHALL reject the selection as a Corner_Rejection, SHALL name the problem as corners started at the wrong corner, and SHALL tell the user which corner to start from, stated relative to the printed Top_Indicator as the corner at the left end of the edge that carries the printed Top_Indicator when that edge is read as the top of the Card, and identified on the photograph by marking the tapped corner at that position.
21. WHEN a Corner_Rejection for corners started at the wrong corner occurs, THE App SHALL apply criteria 4.15 to 4.17, so that the Aligner, the Decoder, and the Interpreter are not invoked, the original photograph stays displayed and unmodified, and the user can retry by undoing the most recent corner or restarting, with the keyboard as well as with a pointer or touch.
22. IF no edge qualifies as carrying the Top_Indicator under criterion 4.19, THEN THE App SHALL NOT reject the selection on that check, SHALL continue to decode, and SHALL display a non-blocking notice that the top indicator could not be confirmed.
23. WHEN four Corner_Markers are detected in the photograph and each of the four tapped corners lies within 0.055 of the Scan_Area side (about 9 mm, assumed threshold) of the matching outer corner of the Answer_Grid, measured in Card_Coordinates through the mapping from the detected Corner_Markers, THE App SHALL align to the detected Corner_Markers instead of the tapped corners, SHALL display one notice saying that the taps outlined the answer boxes, and SHALL draw the detected corners on the photograph. This criterion applies whether or not the tapped corners would pass Corner_Validation or would decode to a valid card.
24. IF the tapped corners do not match the Answer_Grid under criterion 4.23, or fewer than four Corner_Markers are detected in the photograph, THEN THE App SHALL NOT replace the tapped corners, so that the recovery never hides a Corner_Rejection or a Card_Reading_Problem.
25. WHEN the App aligns to detected Corner_Markers under criterion 4.23, THE App SHALL run Corner_Validation on the detected corners before decoding, and, for a photograph that has Ground_Truth_Positions, THE Highlighter SHALL place the four corners and the centers of all 24 Choice regions within the Alignment_Tolerance of their Ground_Truth_Positions.

### Requirement 5: Mark Decoding and Row Validation (Milestone 1)

**User Story:** As a student, I want the app to read my shaded marks and tell me about mistakes, so that I can fix my card.

Precedence rationale: the Problem_Precedence ranks problems about what the pencil mark physically is (uncertain_mark, then multiple_marks) before problems about where the row sits in the card (marked_after_blank), and ranks those before problems that depend on knowing the row's Instruction (repeat_without_action). A student who sees "uncertain mark" first fixes the shading, and the next scan then reports any remaining problem. The repeat_without_action condition is evaluated only for a row whose Instruction is determinable, so it never competes with a card-reading ambiguity.

#### Acceptance Criteria

1. THE Decoder SHALL classify each of the 24 Choice regions as marked, blank, or uncertain, sampling only pixels inside the region defined by the Card_Layout.
2. WHEN a row has no marked or uncertain Choice, THE Decoder SHALL set that row to blank, regardless of earlier rows.
3. WHEN the first blank row is found, THE Decoder SHALL treat only the rows before it as Program rows, subject to criterion 5.16.
4. WHEN a row has a Choice classified as uncertain, THE Decoder SHALL record the condition uncertain_mark for that row.
5. WHEN a row has two or more marked Choices, THE Decoder SHALL record the condition multiple_marks for that row.
6. WHEN a row has at least one marked or uncertain Choice and any earlier row is blank, THE Decoder SHALL record the condition marked_after_blank for that row.
7. WHEN a row precedes the first blank row, has exactly one marked Choice that is Repeat_Previous, has no uncertain Choice, and no earlier row has a decoded Instruction of Forward, Turn_Left, or Turn_Right, THE Decoder SHALL record the condition repeat_without_action for that row.
8. WHEN a row has one or more recorded conditions, THE Decoder SHALL report the first applicable condition in the Problem_Precedence (uncertain_mark, multiple_marks, marked_after_blank, repeat_without_action) as the Primary_Problem and SHALL set the Row_State to the type of the Primary_Problem.
9. WHEN a row has more than one recorded condition, THE Decoder SHALL keep every condition other than the Primary_Problem in the Secondary_Problems list of that row, in Problem_Precedence order.
10. WHEN a row has exactly one marked Choice, no uncertain Choice, no earlier blank row, and no recorded condition, THE Decoder SHALL set that row to valid with the corresponding Instruction.
11. WHEN the Decoder reports a Primary_Problem, THE Decoder SHALL include in the Decoded_Card the row number, the problem type, the Secondary_Problems, and a plain-language explanation of the Primary_Problem.
12. IF the Decoded_Card contains any Primary_Problem, THEN THE App SHALL NOT start the Interpreter and SHALL label the problem as a card-reading problem.
13. WHEN the Decoder processes identical pixel data with identical Alignment_Inputs (the same four corners, whether tapped or detected), THE Decoder SHALL produce identical full results: the entire Decoded_Card, including the alignment mapping, every Choice classification, every Primary_Problem, every Secondary_Problems list, and every explanation. Different Alignment_Inputs for the same pixel data can produce different alignment mappings, and that difference is not a violation of this criterion.
14. THE Decoder SHALL expose a Decoded_Card that, for each Choice, includes its classification and its region in Card_Coordinates.
15. THE Decoder SHALL retain in the Decoded_Card, for every one of the six rows, the Row_State, the Primary_Problem, the Secondary_Problems, and the classification of every Choice, whether or not the card is valid and including rows after the first blank row.
16. WHEN no row before the first blank row has a Card_Reading_Problem and no row has the condition marked_after_blank, THE Decoder SHALL create the Program in the Decoded_Card from the decoded Instructions of the rows before the first blank row.
17. IF any row before the first blank row has a Card_Reading_Problem, or any row has the condition marked_after_blank, THEN THE Decoder SHALL leave the Program absent from the Decoded_Card, SHALL NOT create a partial Program, and THE App SHALL NOT start the Interpreter.
18. WHEN the first row is blank and no row has the condition marked_after_blank, THE Decoder SHALL create an empty Program, THE App SHALL disable Run and Step, and THE App SHALL display a plain-language message that the card has no instructions, labeled as an empty card and not as a card-reading problem or a collision.
19. WHEN a Choice contains light pencil shading that is clearly darker than the surrounding paper but does not reach the marked threshold (test definition with assumed values: shading at about 80 percent of the local paper luminance across the Choice, or firm shading across only 40 percent of the Choice width), THE Decoder SHALL classify that Choice as uncertain, not blank, so that the row containing that Choice has the Row_State uncertain_mark.

### Requirement 6: Diagnostic Screen with Mark Outlines (Milestone 1)

**User Story:** As a developer, I want to see exactly what the decoder recognized on my photo, so that I can test the scanner with a real photograph.

#### Acceptance Criteria

1. THE Diagnostic_Screen SHALL display the original photograph at its original orientation and aspect ratio.
2. THE Diagnostic_Screen SHALL draw, on the original photograph, an outline around each Choice classified as marked, using the Highlighter and the inverse Aligner mapping.
3. THE Diagnostic_Screen SHALL draw outlines for marked, uncertain, and blank Choices with different line styles and a text label for each, so that classification does not depend on color alone.
4. THE Diagnostic_Screen SHALL draw the four detected or tapped corner points on the original photograph.
5. THE Diagnostic_Screen SHALL display, for each of the six rows, the Row_State and the decoded Instruction or the Primary_Problem.
6. WHEN a row has a Primary_Problem, THE Diagnostic_Screen SHALL highlight that row's regions on the original photograph, display the plain-language explanation next to the row summary, and list the row's Secondary_Problems.
7. WHEN the user selects a row in the row summary, THE Diagnostic_Screen SHALL emphasize that row's outlines on the photograph.
8. THE Diagnostic_Screen SHALL be reachable from the first screen without scrolling on a 360 by 640 pixel viewport.
9. WHERE a developer chooses to view the rectified Card, THE Diagnostic_Screen SHALL display the Card after alignment next to the original photograph.
10. WHEN a photograph that has Ground_Truth_Positions is aligned, THE Diagnostic_Screen SHALL draw the four corners and the center of every Choice region within the Alignment_Tolerance of their Ground_Truth_Positions.
11. WHEN the user uploads one real photograph of a marked Card and taps its four corners, THE Diagnostic_Screen SHALL display the Row_State of all six rows and the outlines of all 24 Choice regions on that photograph, with no automatic alignment or webcam capture required.

### Requirement 7: Sample Card and Bundled Before-and-After Images (Milestone 1)

**User Story:** As a judge, I want to try the demo from bundled images, so that I can evaluate the app without a printer or a camera.

#### Acceptance Criteria

1. THE App SHALL display a "Try a sample card" control on the first screen.
2. WHEN the user activates "Try a sample card", THE App SHALL load the Sample_Card image and pass its pixels to the same Decoder function used for uploads, using the same alignment flow as for uploads.
3. THE App SHALL use one Decoder function for photo upload, sample images, and webcam snapshot, with no Input_Source-specific classification logic.
4. THE App SHALL bundle the Demo_Card_Pair so that a judge can complete the entire scan, collision, correction, and escape sequence without a printer and without a camera.
5. THE App SHALL decode the Sample_Card and the Corrected_Card through the same Decoder pipeline as an uploaded photo, with no precomputed Decoded_Card, no precomputed Program, and no code path that depends on which bundled image was loaded.
6. THE App SHALL load the Sample_Card and the Corrected_Card each from its own single replaceable image file that the developer can swap for a real photograph without changing source code.
7. WHERE the developer replaces the Demo_Card_Pair with real photographs, THE README SHALL require that both photographs show the same physical card, photographed before and after changing only row 2.
8. WHEN the Demo_Card_Pair is decoded, THE Decoder SHALL produce Row_Content that is identical for rows 1 and 3 and for rows 4 to 6 (blank), and that differs only in row 2. The comparison SHALL use Row_Content only and SHALL NOT require equal alignment mappings, and the alignment of each photograph SHALL be tested independently, by checking that photograph's own mapping against its own Ground_Truth_Positions or its own tapped corners within the Alignment_Tolerance.
9. WHEN the Sample_Card is decoded, THE Decoder SHALL produce a Program of Forward, Repeat_Previous, Forward.
10. WHEN the Corrected_Card is decoded, THE Decoder SHALL produce a Program of Forward, Turn_Right, Forward.
11. WHILE automatic alignment is not yet available (Milestones 1 to 3), THE App SHALL align each bundled image through the Corner_Tap_Fallback.

## Milestone 2: Interpreter and Level

### Requirement 8: Instruction Semantics (Milestone 2)

**User Story:** As a student, I want each instruction to do one clear thing, so that I can predict what the ghost will do.

#### Acceptance Criteria

1. WHEN the Interpreter executes Forward and the tile ahead of the Ghost is open floor, THE Interpreter SHALL move the Ghost one tile in its heading and record the Outcome moved.
2. WHEN the Interpreter executes Turn_Left, THE Interpreter SHALL rotate the Ghost heading 90 degrees counterclockwise without changing its position and record the Outcome turned.
3. WHEN the Interpreter executes Turn_Right, THE Interpreter SHALL rotate the Ghost heading 90 degrees clockwise without changing its position and record the Outcome turned.
4. WHEN the Interpreter executes Repeat_Previous, THE Interpreter SHALL execute the most recent preceding Forward, Turn_Left, or Turn_Right action one additional time.
5. IF the Interpreter executes Forward, including Forward supplied through Repeat_Previous, and the tile ahead of the Ghost is a wall or lies outside the Maze, THEN THE Interpreter SHALL leave the Ghost position and heading unchanged, record the attempted tile, and record the Outcome collision.
6. IF the Interpreter records a collision, THEN THE Interpreter SHALL stop execution and SHALL NOT execute later rows.
7. WHEN the Ghost enters the exit tile, THE Interpreter SHALL record the Outcome exit_reached and stop execution.
8. WHEN the Interpreter executes a Program from the same start state twice, THE Interpreter SHALL produce identical Execution_Traces.
9. FOR ALL Programs, executing four consecutive Turn_Right Instructions SHALL leave the Ghost heading equal to its starting heading.
10. WHEN the Interpreter executes Turn_Left or Turn_Right, including a turn supplied through Repeat_Previous, THE Interpreter SHALL determine the new heading and the Outcome without reading the tile ahead of the Ghost, SHALL leave the Ghost position unchanged, SHALL record the attempted tile as none, and SHALL record the Outcome turned.
11. WHEN the Ghost faces a wall or the Maze boundary and the Interpreter executes Turn_Right, THE Interpreter SHALL record the Outcome turned, rotate the heading 90 degrees clockwise, leave the position unchanged, and record the attempted tile as none.
12. WHEN the Ghost faces a wall or the Maze boundary and the Interpreter executes Turn_Left, THE Interpreter SHALL record the Outcome turned, rotate the heading 90 degrees counterclockwise, leave the position unchanged, and record the attempted tile as none.

### Requirement 9: Execution Trace and Repeat Attribution (Milestone 2)

**User Story:** As a student, I want every step tied to the row that caused it, so that I can find the mark responsible for a result.

#### Acceptance Criteria

1. THE Interpreter SHALL produce one Step_Record for each executed Instruction.
2. THE Interpreter SHALL include in each Step_Record the source row number, the position and heading before, the position and heading after, the attempted tile, and the Outcome.
3. WHEN a Step_Record results from Repeat_Previous, THE Interpreter SHALL include in that Step_Record both the row number of the Repeat_Previous row and the row number of the earlier row that supplied the repeated action.
4. WHEN the Interpreter executes a Turn_Left or Turn_Right Instruction, THE Interpreter SHALL set the attempted tile to none.
5. WHEN the Interpreter executes Repeat_Previous and the preceding action row is itself a Repeat_Previous row, THE Interpreter SHALL attribute the supplying row to the earliest non-repeat row whose action is being repeated.
6. THE Interpreter SHALL operate on a Program value only and SHALL NOT read the image, the photograph, or the Decoder internals.

### Requirement 10: Maze Definition and Worksheet Maze (Milestone 2)

**User Story:** As a judge, I want one small, fixed level that is also printed on the worksheet, so that the scan-to-debug loop is easy to follow on paper and on screen.

#### Acceptance Criteria

1. THE Maze SHALL define the Ghost start at (1,3) facing north, using zero-based (column, row) coordinates.
2. THE Maze SHALL define open floor at (1,2), a wall at (1,1), and the exit at (2,2).
3. THE Maze SHALL treat every coordinate outside its grid as a wall.
4. THE Maze SHALL be defined in one data structure used by the Interpreter, the renderer, and the Card_Printer.
5. THE App SHALL provide exactly one level.
6. THE Card_Printer SHALL render on the Worksheet, outside the Scan_Area, a printed maze that shows every tile as open floor, wall, or exit, with column and row labels.
7. THE Card_Printer SHALL render on the Worksheet, outside the Scan_Area, the Ghost starting tile and starting direction as a text label and an arrow, both read from the Maze data structure.
8. THE Card_Printer SHALL render on the Worksheet, outside the Scan_Area, a Predict_Run_Fix exercise of three numbered steps: predict where the Ghost stops, scan and run the Program, and change one mark and rescan.
9. THE Card_Printer SHALL derive the printed maze representation (tiles, start tile, and start direction) from the Maze data structure and SHALL NOT define a second copy of the maze.
10. WHEN the Maze data structure is changed in a test, THE Card_Printer SHALL produce a printed maze representation that reflects the change.
11. THE Card_Printer SHALL keep all Worksheet text for the maze and the exercise outside every Choice region.

### Requirement 11: Demo Outcomes as Tests (Milestone 2)

**User Story:** As a developer, I want both demo outcomes encoded as tests before they are animated, so that the demonstration is reliable.

#### Acceptance Criteria

1. WHEN the Program is Forward, Repeat_Previous, Forward, THE Interpreter SHALL produce a first Step_Record with source row 1, position (1,3) to (1,2), heading north to north, and Outcome moved.
2. WHEN the Program is Forward, Repeat_Previous, Forward, THE Interpreter SHALL produce a second Step_Record with source row 2, supplying row 1, attempted tile (1,1), position (1,2) before and after, and Outcome collision.
3. WHEN the Program is Forward, Repeat_Previous, Forward, THE Interpreter SHALL produce an Execution_Trace of exactly two Step_Records and SHALL NOT execute row 3.
4. WHEN the Program is Forward, Turn_Right, Forward, THE Interpreter SHALL produce a second Step_Record with source row 2, heading north before and east after, position (1,2) before and after, attempted tile none, and Outcome turned.
5. WHEN the Program is Forward, Turn_Right, Forward, THE Interpreter SHALL produce a third Step_Record with source row 3, position (1,2) to (2,2), attempted tile (2,2), and Outcome exit_reached.
6. WHEN the Row_Content decoded from the Corrected_Card differs from the Row_Content decoded from the Sample_Card only in row 2, which changes from Repeat_Previous to Turn_Right, with rows 1 and 3 and rows 4 to 6 identical, THE App SHALL produce the Program Forward, Turn_Right, Forward from the Corrected_Card. This comparison SHALL NOT require equal alignment mappings, and the alignment of each photograph SHALL be verified separately against that photograph's own Ground_Truth_Positions or tapped corners.
7. THE test suite SHALL include the tests for criteria 1 to 5 and those tests SHALL exist in the repository before any animation code for the Ghost is added.

## Milestone 3: Desk Interface and Debugger

### Requirement 12: Haunted Classroom Desk View (Milestone 3)

**User Story:** As a judge, I want to see the card photo and the maze side by side, so that cause and effect are visible at once.

#### Acceptance Criteria

1. WHILE the viewport width is at least 900 pixels, THE Desk_View SHALL display the photographed Card and the Maze side by side.
2. WHILE the viewport width is below 900 pixels, THE Desk_View SHALL stack the photographed Card and the Maze vertically and keep a panel showing the current Instruction visible without scrolling.
3. THE Desk_View SHALL render the Ghost, walls, exit, and current-instruction marker with four different silhouettes that are distinguishable in a grayscale rendering.
4. THE Desk_View SHALL use a warm paper background, dark ink text and lines, and one accent color.
5. WHILE a Step_Record is current, THE Highlighter SHALL draw a pencil-circling style ring around the source Mark on the photograph.
6. WHILE the current Step_Record comes from Repeat_Previous, THE Highlighter SHALL highlight both the Repeat_Previous Mark and the supplying Mark, each with a text label.
7. THE Desk_View SHALL display a text label for the current Instruction in addition to any color or shape cue.

### Requirement 13: Run, Step, and Reset (Milestone 3)

**User Story:** As a student, I want to run the whole program or go one step at a time, so that I can see what happens.

#### Acceptance Criteria

1. THE App SHALL provide Run, Step, and Reset controls on the Desk_View.
2. WHEN the user activates Step, THE App SHALL advance exactly one Step_Record in the Execution_Trace and update the Ghost, the Maze highlight, and the Debugger from that Step_Record.
3. WHEN the user activates Run, THE App SHALL advance through the remaining Step_Records in order and update the Ghost, the Maze highlight, and the Debugger from each Step_Record.
4. WHEN the user activates Reset, THE App SHALL return the Ghost to the start state, clear the current Step_Record, and keep the Decoded_Card and photograph.
5. WHEN Run completes, THE App SHALL show the same final Ghost position, heading, and Outcome as the final state reached by activating Step once per Step_Record from reset.
6. IF the Execution_Trace is complete, THEN THE App SHALL disable Step and Run and keep Reset enabled.
7. WHILE no valid Program is loaded, THE App SHALL disable Run and Step.
8. THE App SHALL drive all Ghost movement, highlighting, and Debugger content from the Execution_Trace and SHALL NOT recompute behavior from the Maze separately.

### Requirement 14: Collision Debugging (Milestone 3)

**User Story:** As a student, I want a collision to point to the mark that caused it, so that I can fix the right row.

#### Acceptance Criteria

1. WHEN the current Step_Record has the Outcome collision, THE Maze view SHALL highlight the attempted tile with a text label "Blocked".
2. WHEN the current Step_Record has the Outcome collision, THE Highlighter SHALL highlight the source Mark on the original photograph.
3. WHEN the current Step_Record has the Outcome collision, THE Debugger SHALL display exactly one sentence that states which row was executed and what blocked the Ghost.
4. THE Debugger collision sentence SHALL NOT name an Instruction that would resolve the collision.
5. WHEN the Program is Forward, Repeat_Previous, Forward and the user runs it, THE App SHALL highlight the row 2 Repeat_Previous Mark and the row 1 Forward Mark and display the tile (1,1) as blocked.
6. WHEN the current Step_Record has the Outcome exit_reached, THE Debugger SHALL display a text message that the Ghost escaped.
7. THE Debugger SHALL display a collision from a correctly decoded Program with a label that differs from the label used for a Card_Reading_Problem.
8. WHEN the current Step_Record has the Outcome turned, THE Debugger SHALL display no collision label, including when the Ghost faces a wall.

### Requirement 15: Rescan Loop and Bundled Before-and-After Demo (Milestone 3)

**User Story:** As a judge or student, I want to change a mark, rescan, and see a different result, so that I learn how my edits change the program.

#### Acceptance Criteria

1. WHEN the user submits a new image from any Input_Source, THE App SHALL replace the Decoded_Card, the Program, the Execution_Trace, and the photograph, and reset the Ghost to the start state.
2. WHEN the user submits a new image, THE App SHALL discard highlights tied to the previous photograph.
3. WHEN the rescanned card has row 2 changed from Repeat_Previous to Turn_Right, THE App SHALL show the Ghost reaching the exit tile (2,2) after Run.
4. THE App SHALL provide a control to return to the Diagnostic_Screen from the Desk_View for the same photograph without rescanning.
5. WHEN the Program decoded from the Sample_Card has run and produced a collision, THE App SHALL display a "Try the corrected card" control.
6. WHEN the user activates "Try the corrected card", THE App SHALL load the Corrected_Card image, pass its pixels to the same Decoder function used for uploads, and replace the Decoded_Card, the Program, the Execution_Trace, and the photograph.
7. WHEN the Corrected_Card has been decoded and the user activates Run, THE App SHALL show the Ghost reaching the exit tile (2,2) and the Debugger message that the Ghost escaped.
8. THE App SHALL allow a judge to complete the full sequence of sample scan, collision, highlighted mark, "Try the corrected card", and escape using only the bundled Demo_Card_Pair, with no printer and no camera.

## Milestone 4 (continued): Automatic Alignment and Webcam

### Requirement 21: Webcam Snapshot (Milestone 4)

**User Story:** As a student, I want to scan with a webcam, so that I can read a card on paper without taking and uploading a photo.

#### Acceptance Criteria

1. WHEN the user activates the webcam option and grants camera permission, THE App SHALL display a live preview and a capture control.
2. WHEN the user activates the capture control, THE App SHALL capture one still frame at the camera's delivered resolution and pass its pixels to the same Decoder function used for uploads.
3. IF the user denies camera permission or no camera is available, THEN THE App SHALL display a message stating that the camera is unavailable and SHALL present photo upload and "Try a sample card" controls in that message.
4. WHEN the user leaves the webcam mode or captures a frame, THE App SHALL stop the camera stream.
5. THE App SHALL apply the same Decoder, the same Aligner, and the same Corner_Tap_Fallback to a webcam frame as to an uploaded photo.

## Milestone 5: Quality, Accessibility, and Packaging

### Requirement 16: Accessibility and Motion (Milestone 5)

**User Story:** As a student who uses a keyboard or has motion sensitivity, I want the app to be usable without a mouse or animation, so that I can take part.

#### Acceptance Criteria

1. THE App SHALL allow every control, including Corner_Tap_Fallback, Run, Step, Reset, webcam capture, sample card, and "Try the corrected card", to be operated with the keyboard alone.
2. THE App SHALL display a visible focus indicator with at least 3:1 contrast against adjacent colors on every focusable element.
3. THE App SHALL convey each classification, outcome, and highlight with a text label in addition to any color.
4. WHILE the user's system setting prefers reduced motion, THE App SHALL replace Ghost movement animation and pencil-ring animation with an immediate state change.
5. WHEN the current Step_Record changes, THE App SHALL announce a text description of the Step_Record in an ARIA live region.
6. THE App SHALL provide a text alternative for the photograph, Maze, and Card that states the current Program rows and the Ghost position.
7. THE App SHALL use body text with at least 4.5:1 contrast against its background.

### Requirement 17: Print Stylesheet (Milestone 5)

**User Story:** As a teacher, I want to print the worksheet cleanly, so that students can mark the card with pencil and work the exercise.

#### Acceptance Criteria

1. WHEN the user prints the worksheet page, THE App SHALL print only the Worksheet (the Card, the printed maze, the Ghost start information, and the Predict_Run_Fix exercise) and omit navigation, controls, and decorative backgrounds.
2. WHEN the user prints the worksheet page on A4 or US Letter paper, THE App SHALL print the complete Worksheet on one page with all four Corner_Markers and all Worksheet content inside the printable area.
3. THE App SHALL provide a "Print card" control that opens the browser print dialog.
4. WHEN the user prints the worksheet page, THE App SHALL print the maze, the start information, and the exercise outside the Scan_Area and outside every Choice region.

### Requirement 18: Automated Tests (Milestone 5)

**User Story:** As a developer, I want automated tests across the decoder and interpreter, so that the demo is trustworthy.

#### Acceptance Criteria

1. THE test suite SHALL include Interpreter tests for turns, movement, collisions, Repeat_Previous attribution, and equivalence between Step and Run.
2. THE test suite SHALL include Decoder tests for blank rows, two marks in one row, an uncertain mark, a marked row after a blank row, and Repeat_Previous without a preceding action.
3. THE test suite SHALL include Decoder tests on generated images with known marks under rotation up to 30 degrees, perspective distortion up to 25 degrees, and brightness gradients up to 40 percent, asserting that the decoded Instructions and the Row_Classification (every Row_State and every Choice classification) equal those of the untransformed image of the same Card.
4. THE test suite SHALL include a round-trip test in which the Card_Layout is used to generate a marked image, the Decoder reads it, and the Decoded_Card equals the marks that were generated.
5. THE test suite SHALL include a test that the Sample_Card and an uploaded file of the same image, decoded with the same Alignment_Inputs, produce identical Decoded_Cards, and a test that the Demo_Card_Pair decodes through the same Decoder function to Programs Forward, Repeat_Previous, Forward and Forward, Turn_Right, Forward, with Row_Content that is identical for rows 1 and 3 and rows 4 to 6 and differs only in row 2. The Demo_Card_Pair test SHALL compare Row_Content and SHALL NOT compare whole Decoded_Cards or alignment mappings, and a separate test for each photograph SHALL check that photograph's own alignment mapping against its own Ground_Truth_Positions or tapped corners.
6. THE test suite SHALL run with a single command and complete without network access.
7. THE Build_Notes SHALL list generated-image test results separately from real camera test results.
8. THE test suite SHALL include alignment-accuracy tests, separate from the decode-equality tests in criterion 3, that compare Highlighter-drawn corners and Choice region centers with Ground_Truth_Positions in original photograph pixels and require each to be within the Alignment_Tolerance.
9. THE test suite SHALL include Interpreter tests in which Turn_Right and Turn_Left are executed while the Ghost faces a wall (and while it faces the Maze boundary) and in which each result has the Outcome turned, an unchanged position, and the attempted tile none.
10. THE test suite SHALL include a Decoder test in which a row after a blank row has two marked Choices and one uncertain Choice and the Decoded_Card reports uncertain_mark as the Primary_Problem, reports multiple_marks and marked_after_blank, in that order, as Secondary_Problems, and reports the same result when the same pixel data is decoded again.
11. THE test suite SHALL include a test that the printed maze representation, including the start tile and start direction, equals the representation derived from the Maze data structure, and a test that changing the Maze data structure changes the printed representation.
12. THE test suite SHALL include a test that a Repeat_Previous row that follows a blank row reports marked_after_blank as the Primary_Problem and does not report repeat_without_action.
13. WHEN Milestone 4 is delivered, THE test suite SHALL include a test that a webcam-style frame of the Sample_Card image, decoded with the same Alignment_Inputs as an uploaded file of that image, produces identical Decoded_Cards.
14. THE developer SHALL add each test in the milestone that delivers the behavior the test checks.
15. THE test suite SHALL include a test that a duplicate tap (the same location tapped twice, or two corners at the same point) produces a Corner_Rejection that names duplicate corners with a plain-language retry message, that the Decoder is not invoked, and that the original photograph is still displayed and unmodified.
16. THE test suite SHALL include a test that a selection with three nearly collinear corners produces a Corner_Rejection that names nearly collinear corners, that the Decoder is not invoked, and that the original photograph is preserved.
17. THE test suite SHALL include a test that a crossed (self-intersecting) selection produces a Corner_Rejection that names crossed corners, that the Decoder is not invoked, and that the original photograph is preserved, and a test that a valid selection at the 30 degree rotation and 25 degree tilt limits passes Corner_Validation.
18. THE test suite SHALL include a test in which a Card photographed with the printed Top_Indicator along a different edge of the photograph (rotated by 90, 180, and 270 degrees) is tapped as a clockwise sequence that starts at the wrong corner and produces a Corner_Rejection that names corners started at the wrong corner and states the corner to start from, that the Aligner, the Decoder, and the Interpreter are not invoked, and that the original photograph is preserved, and a test in which a clockwise sequence that starts at the printed top-left corner of the same rotated Card passes Corner_Validation and decodes to the same Row_Content as the unrotated Card.
19. THE test suite SHALL include a test that decodes a generated photograph at full size and downscaled by factors of 0.5 and 0.25, with the same corners given in original photograph pixels, and asserts that the Row_Content equals the full-size Row_Content and that the Highlighter-drawn corners and Choice region centers on the original photograph are within the Alignment_Tolerance of their Ground_Truth_Positions.
20. THE test suite SHALL include a Decoder test in which an invalid card (a row before the first blank row with a Card_Reading_Problem, and separately a marked row after a blank row) retains the Row_State, Primary_Problem, Secondary_Problems, and every Choice classification for all six rows, produces no Program, and does not start the Interpreter.
21. THE test suite SHALL include a Decoder test in which a valid card (every row before the first blank row valid and no marked row after a blank row) produces a Program equal to the decoded Instructions of those rows, with the diagnostics of all six rows retained.
22. THE test suite SHALL include a Corner_Validation test in which four corners pass criteria 4.10 to 4.13 and no edge satisfies the thresholds in criterion 4.19, and asserts that the App does not reject the selection on the Top_Indicator check, invokes the Decoder, and displays a non-blocking notice that the top indicator could not be confirmed.
23. THE test suite SHALL include a Decoder test in which the first row is blank, and asserts that the Decoded_Card contains an empty Program, that Run and Step are disabled, and that the App displays the message that the card has no instructions, labeled as an empty card and not as a card-reading problem or a collision.
24. THE test suite SHALL include a scanner case matrix in which both bundled images are passed as uploaded files through the same load, alignment, and decode path a user takes, covering: unchanged; downscaled; embedded in a larger phone-sized frame; rotated by 30 degrees; turned by a quarter turn; dim, uneven light; one Corner_Marker fully cut off; one Corner_Marker partly cut off; the Answer_Grid tapped instead of the Corner_Markers; and a faint mark. Each variant SHALL be derived from the bundled image by a known transform with its Ground_Truth_Positions transformed the same way, and no filename or expected answer SHALL reach the Aligner or the Decoder.
25. THE Build_Notes SHALL record, for each case in criterion 18.24, the failure that the case is designed to catch and the observed result of the case before and after any fix, separately from real-camera results, and SHALL list the behaviors that still need a physical phone photo.

### Requirement 19: Kiro Artifacts and Build Notes (Milestone 5)

**User Story:** As a judge, I want to see how Kiro was used, so that I can evaluate the Kiro workflow.

#### Acceptance Criteria

1. THE repository SHALL track the `.kiro/` directory at its root, including this spec.
2. THE Steering_Document SHALL describe the card format, coordinate conventions, accessibility requirements, and the rule that all Input_Sources use the same Decoder.
3. THE Test_Hook SHALL use the hook file format supported by the installed Kiro version and SHALL run the relevant tests when Decoder or Interpreter source files change.
4. WHEN the developer edits a Decoder or Interpreter source file, THE Test_Hook SHALL run the tests, and THE Build_Notes SHALL record the edit, the command, and the observed result.
5. THE Build_Notes SHALL record actual decisions, commands, results, and failures.
6. THE Kiro usage write-up SHALL describe only Kiro features that the Build_Notes show were used.
7. THE Build_Notes and write-up SHALL NOT contain invented feedback, test results, or deployment URLs.
8. THE Build_Notes SHALL list each item that requires the developer's physical test or recording and mark each as not yet done until the developer completes it.

### Requirement 20: Packaging and Documentation (Milestone 5)

**User Story:** As a judge, I want a working deployment and a short guide, so that I can evaluate the project in about a minute.

#### Acceptance Criteria

1. THE repository SHALL contain a root MIT license file covering the original project code.
2. IF the App uses a third-party image-alignment dependency, THEN THE README SHALL record the dependency name, version, and license.
3. THE App SHALL build for production with a single command and produce static files that run without a backend, account, API key, or paid service.
4. THE README SHALL include deployment instructions for Vercel.
5. THE README SHALL include a 60-second judge walkthrough that uses only the bundled Demo_Card_Pair, needs no printer and no camera, and covers the sequence: scan the sample card, ghost hits a wall, responsible mark highlighted, "Try the corrected card", ghost escapes.
6. THE README SHALL state which items still need the developer's physical test or recording.
7. THE README SHALL NOT contain a deployment URL until the developer supplies one.
8. THE repository SHALL contain a short Kiro usage write-up drafted from the Build_Notes.
9. THE README SHALL explain how to replace the two Demo_Card_Pair image files with real photographs and SHALL state that both photographs must show the same physical card before and after changing only row 2.
10. THE README SHALL describe the printable worksheet, including the printed maze and the Predict_Run_Fix exercise.
