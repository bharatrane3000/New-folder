export const STUDY_SAMPLES = [
  {
    id: 'sample-neural-networks',
    title: 'Neural Networks & Backpropagation',
    category: 'Computer Science',
    sourceType: 'text',
    description: 'Perceptrons, activation functions, loss minimization, chain rule gradients, and regularization.',
    text: `[Artificial Neurons and Perceptrons]
An artificial neuron computes a weighted sum of its input features plus a learnable bias term before passing the result through a nonlinear activation function. Without nonlinearity, stacking multiple linear layers collapses mathematically into a single linear transformation, preventing the network from modeling curved decision boundaries. A Perceptron is the earliest single-layer binary classifier introduced by Frank Rosenblatt, which updates weights whenever a training example is misclassified.

[Activation Functions: ReLU, Sigmoid, and Softmax]
ReLU (Rectified Linear Unit) is defined as f(x) = max(0, x) and has become the default hidden-layer activation because its constant gradient of 1 for positive inputs mitigates the vanishing gradient problem. By contrast, Sigmoid squashes real numbers into the interval (0, 1), making it useful for binary probability outputs, though large positive or negative inputs cause saturation where gradients approach zero. Softmax converts a vector of raw logits into a normalized probability distribution summing to 1 across mutually exclusive classes.

[Loss Functions and Gradient Descent]
A loss function quantifies how far model predictions deviate from ground-truth targets across a dataset. Mean Squared Error (MSE) measures average squared residuals for regression tasks, whereas Cross-Entropy Loss penalizes confident wrong predictions logarithmically in classification problems. Gradient Descent iteratively updates parameters in the opposite direction of the gradient vector, scaled by a hyperparameter called the learning rate. Choosing a learning rate that is too large causes divergence, whereas an overly small learning rate slows convergence dramatically.

[Backpropagation and the Chain Rule]
Backpropagation is the dynamic-programming algorithm used to compute exact partial derivatives of the loss with respect to every weight and bias in a neural network. By applying the calculus chain rule backward from the output layer to the input layer, each layer reuses upstream error signals instead of recomputing redundant paths. Automatic differentiation frameworks such as PyTorch and JAX build computational graphs during the forward pass and propagate gradients efficiently during the backward pass.

[Generalization, Overfitting, and Regularization]
Overfitting occurs when a model memorizes noise in the training set rather than learning generalizable patterns, causing low training error but high validation error. Regularization techniques constrain model complexity to improve out-of-sample generalization. L2 weight decay adds a penalty proportional to the squared magnitude of weights, while Dropout randomly zeroes a fraction of hidden activations during training so neurons cannot co-adapt excessively. Early stopping halts optimization as soon as validation loss begins rising consistently.`,
  },
  {
    id: 'sample-cellular-respiration',
    title: 'Cellular Respiration & ATP Synthesis',
    category: 'Biology',
    sourceType: 'text',
    description: 'Glycolysis, pyruvate oxidation, Krebs cycle, electron transport chain, and chemiosmosis.',
    text: `[Overview of Cellular Energy Metabolism]
Cellular respiration is the set of catabolic metabolic pathways by which cells oxidize organic fuel molecules such as glucose to generate ATP (adenosine triphosphate), the primary energy currency of living organisms. The complete aerobic oxidation of one glucose molecule follows the overall reaction C6H12O6 + 6 O2 -> 6 CO2 + 6 H2O plus usable chemical energy. Aerobic respiration yields roughly 30 to 32 ATP molecules per glucose, whereas anaerobic pathways capture far less energy.

[Glycolysis in the Cytosol]
Glycolysis takes place in the cytosol and does not require molecular oxygen, making it universal across almost all prokaryotic and eukaryotic organisms. During the energy-investment phase, two ATP molecules phosphorylate glucose and destabilize the six-carbon ring so it splits into two three-carbon molecules of G3P (glyceraldehyde-3-phosphate). During the payoff phase, substrate-level phosphorylation produces four ATP and reduces two NAD+ coenzymes to NADH, resulting in a net gain of 2 ATP, 2 NADH, and 2 pyruvate molecules per glucose.

[Pyruvate Oxidation and the Citric Acid Cycle]
In eukaryotic cells, pyruvate enters the mitochondrial matrix where the pyruvate dehydrogenase complex oxidizes it into Acetyl-CoA, releasing one CO2 and generating one NADH per pyruvate. The Citric Acid Cycle (also known as the Krebs Cycle) then completes the breakdown of Acetyl-CoA across eight enzyme-catalyzed steps. Each turn of the cycle oxidizes one two-carbon acetyl group into two CO2 molecules while producing 3 NADH, 1 FADH2, and 1 GTP or ATP via substrate-level phosphorylation.

[Electron Transport Chain and Chemiosmosis]
Oxidative phosphorylation occurs along the inner mitochondrial membrane and generates nearly 90 percent of cellular ATP. NADH and FADH2 donate high-energy electrons to protein Complexes I through IV of the Electron Transport Chain (ETC). As electrons pass down progressively more electronegative carriers toward the terminal electron acceptor O2, Complexes I, III, and IV pump protons (H+) from the mitochondrial matrix into the intermembrane space. Oxygen combines with electrons and protons to form water; without O2, electron flow halts completely. Chemiosmosis uses the resulting electrochemical proton gradient (proton-motive force) to drive ATP synthase, a molecular rotary motor that phosphorylates ADP into ATP.

[Anaerobic Respiration and Fermentation]
When oxygen is scarce, cells regenerate NAD+ from NADH so glycolysis can continue producing a modest 2 ATP per glucose. Lactic acid fermentation reduces pyruvate directly into lactate in mammalian skeletal muscle during intense exercise and in yogurt-producing bacteria. Alcoholic fermentation decarboxylates pyruvate into acetaldehyde and reduces it to ethanol and CO2 in yeast.`,
  },
  {
    id: 'sample-macroeconomics-policy',
    title: 'Macroeconomics: Monetary & Fiscal Policy',
    category: 'Economics',
    sourceType: 'text',
    description: 'Aggregate demand, central bank tools, fiscal multipliers, Phillips curve, and crowding out.',
    text: `[Aggregate Demand and Economic Equilibrium]
Aggregate Demand (AD) represents the total quantity of final goods and services demanded across an economy at any overall price level, expressed as AD = C + I + G + NX (consumption, investment, government purchases, and net exports). Short-run macroeconomic fluctuations occur when shocks shift Aggregate Demand or Short-Run Aggregate Supply (SRAS), opening either a recessionary gap below potential GDP or an inflationary gap above full-employment output. Policymakers deploy monetary and fiscal tools to stabilize output, employment, and price stability.

[Monetary Policy and Central Bank Tools]
Monetary policy is conducted by a central bank (such as the Federal Reserve or European Central Bank) to manage the money supply, credit conditions, and short-term interest rates. Open Market Operations (OMOs) refer to the buying and selling of government treasury securities: purchasing bonds injects reserves into the banking system and lowers the policy interest rate, whereas selling bonds drains reserves and raises rates. Lower interest rates stimulate business capital investment and household durable consumption, shifting Aggregate Demand rightward. Conversely, contractionary monetary policy raises interest rates to cool demand-pull inflation.

[Fiscal Policy and the Keynesian Multiplier]
Fiscal policy uses government taxation and public spending to influence aggregate demand directly. Expansionary fiscal policy increases government purchases or cuts household taxes during downturns, while contractionary policy trims spending or raises taxes to restrain overheating. The Keynesian spending multiplier is defined as 1 / (1 - MPC), where MPC is the Marginal Propensity to Consume. Because one person's spending becomes another person's income, an initial dollar of government expenditure generates a larger cumulative increase in real GDP, whereas tax multipliers are slightly smaller in magnitude (-MPC / (1 - MPC)) because households save a portion of tax cuts.

[Inflation, Unemployment, and the Phillips Curve]
The short-run Phillips Curve illustrates an inverse trade-off between inflation and unemployment: lower unemployment tightens labor markets, bids up nominal wages, and pushes prices upward. In the long run, however, the Long-Run Phillips Curve is vertical at the Natural Rate of Unemployment (NAIRU) because workers and firms adjust inflation expectations. Attempting to keep unemployment permanently below its natural rate generates accelerating inflation without lasting output gains.

[Crowding-Out Effect and Policy Lags]
The Crowding-Out Effect occurs when expansionary fiscal deficits force the government to borrow heavily in loanable funds markets, driving up real interest rates and reducing private-sector business investment. Economists also distinguish recognition, legislative, and implementation lags: fiscal bills often face long legislative delays, whereas central banks can adjust interest rates rapidly, though monetary transmission takes several quarters to reach the real economy.`,
  },
];
