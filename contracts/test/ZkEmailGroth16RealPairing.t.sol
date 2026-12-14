// SPDX-License-Identifier: GPL-3.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {EmailClaim, IZkEmailVerifierErrors, ProofKind, Provider} from "../src/IZkEmailVerifier.sol";
import {PassVouchEscrow} from "../src/PassVouchEscrow.sol";
import {CanonicalTicket} from "../src/lib/CanonicalTicket.sol";
import {DKIMRegistry, IDKIMRegistry} from "../src/verifiers/DKIMRegistry.sol";
import {
    IGroth16VerifierBuyer,
    IGroth16VerifierListing,
    IGroth16VerifierSeller,
    ZkEmailGroth16Verifier
} from "../src/verifiers/ZkEmailGroth16Verifier.sol";
import {HookableUSD} from "./mocks/HookableUSD.sol";

/*//////////////////////////////////////////////////////////////
                    GENERATED GROTH16 VERIFIERS
//////////////////////////////////////////////////////////////*/

// The three verifiers below are the unmodified output of `snarkjs zkey export solidityverifier` (snarkjs 0.7.6,
// GPL-3.0 template, which is why this file carries that license). Each is built from its own Groth16 trusted
// setup over a stand-in circuit with the public-signal arity of the matching `ZkEmailGroth16Verifier` kind
// (listing 21, seller 22, buyer 21). They run on the EVM precompiles ecAdd (0x06), ecMul (0x07), and
// ecPairing (0x08), with the `< r` range check on every public signal and `< q` coordinate checks done by the
// precompiles themselves.

contract ListingGroth16Verifier {
    // Scalar field size
    uint256 constant r    = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    // Base field size
    uint256 constant q   = 21888242871839275222246405745257275088696311157297823662689037894645226208583;

    // Verification Key data
    uint256 constant alphax  = 9558154569057687910155066790807843586264866788725165306376439159686043860484;
    uint256 constant alphay  = 8467161811102755870419299641738485461280346483277913714923198680654603013580;
    uint256 constant betax1  = 8165854546119996019986441374220718462827328333400728922869935364005311628700;
    uint256 constant betax2  = 8561360471515468943447104844894630781462849461902564771004226573362759908078;
    uint256 constant betay1  = 6166000119455403104327240445964801584877082810716867893948105530934747705724;
    uint256 constant betay2  = 12468158836980837244132487867050283031124523173280279224936374347729504620472;
    uint256 constant gammax1 = 11559732032986387107991004021392285783925812861821192530917403151452391805634;
    uint256 constant gammax2 = 10857046999023057135944570762232829481370756359578518086990519993285655852781;
    uint256 constant gammay1 = 4082367875863433681332203403145435568316851327593401208105741076214120093531;
    uint256 constant gammay2 = 8495653923123431417604973247489272438418190587263600148770280649306958101930;
    uint256 constant deltax1 = 11204871648064063417008477491194577275052594827620319174635858256864790417244;
    uint256 constant deltax2 = 12722915042255640008709782087093180918081883802160083272172955430283958475787;
    uint256 constant deltay1 = 17150610521146678224990371029493519843430313528974745358179907249941389694630;
    uint256 constant deltay2 = 18332721750325134069327320676251848844714787973537409060062037867906494660858;

    
    uint256 constant IC0x = 5402413710840462167996965725722654590776935734196419909897323098146277536628;
    uint256 constant IC0y = 1869310704885035074925512252571730538246083754692452632678373863954049927391;
    
    uint256 constant IC1x = 19796526912330002583376582134763029492728759426799482628597816512551992426373;
    uint256 constant IC1y = 3388265410785411547477015551695769373711113177907250183914752002544362478431;
    
    uint256 constant IC2x = 18216273841577769915693507580575797767598330522775938855533478560549986647034;
    uint256 constant IC2y = 9826044326483771627360675111241862227131763010487465627686415060684443668002;
    
    uint256 constant IC3x = 7042120005523163912710842664527959763732268575290131572593067358691556562284;
    uint256 constant IC3y = 16026724654769279365227380018737857158381384292924664784855640801306426685878;
    
    uint256 constant IC4x = 17604176876727970471166589200975408758910975668912638453043394168992544692695;
    uint256 constant IC4y = 733517971047052303996426044647375581303070240089812341588916654417000357522;
    
    uint256 constant IC5x = 21066534298082971814262784798229715215730238127848714857082342142512762677728;
    uint256 constant IC5y = 82647440405805384613589995150178048507307651914262934915348553162635601386;
    
    uint256 constant IC6x = 9471488258388939714324425023475054870601787476158980410252816760351114085061;
    uint256 constant IC6y = 3416662245513486305091481024106283397204200971667381413674724602708755848341;
    
    uint256 constant IC7x = 4587128926421802476541539861148453100594130101367362544688641327537189360082;
    uint256 constant IC7y = 18292137158098647818114881992411328655606410375720642716647625847846270263354;
    
    uint256 constant IC8x = 8959005046763127136142423860166249966835083865419353426919717098247369450680;
    uint256 constant IC8y = 15236572713112620285273418897963729996441617236223207741581627220726829666296;
    
    uint256 constant IC9x = 5631279397185762526424179886512255735218465650842486305957112651125711645859;
    uint256 constant IC9y = 20529504131298566802472984315011502558529109303418177445710435776472297068266;
    
    uint256 constant IC10x = 6171609390194674972362567353229648756576329176449691017381114361770399890692;
    uint256 constant IC10y = 20831891110111038500042040911879044059785404173345417834552902137725533808109;
    
    uint256 constant IC11x = 21471339597164366741300913389010698389482590995428035686828444733258282228424;
    uint256 constant IC11y = 6207998570041624200903516572972491713363974944872978582553346476091817280421;
    
    uint256 constant IC12x = 5597601797238482275341126202008992206088211670899087766650570563237792842160;
    uint256 constant IC12y = 3251849848548342121839482523746557643967740161255980936091993250319841437659;
    
    uint256 constant IC13x = 919126577878703875497608045712621042267088406900564379607653531132374829231;
    uint256 constant IC13y = 10278266212528042887587009884567520634791682880792477720419772734451299353188;
    
    uint256 constant IC14x = 12002141551249455784697217431453275747867706646003898433031472952302342881649;
    uint256 constant IC14y = 11546330580535845242715705587239387706682389823593756961359979694261774151853;
    
    uint256 constant IC15x = 18819248106637187897309016940872510701681399709828348791648624470257050451559;
    uint256 constant IC15y = 20918640197070628217542379691012089905125333745476219164833952823380338740541;
    
    uint256 constant IC16x = 14444643541103016714697764694826320995400383369088949958301658712702230167167;
    uint256 constant IC16y = 9742546078656429621341783033628840409745363098792146221625917757508607028883;
    
    uint256 constant IC17x = 2109911262538738642051912159801870972112215308699801161889281486069663268051;
    uint256 constant IC17y = 16245727733900171701490377691475416894532166058052398247668224491338309210824;
    
    uint256 constant IC18x = 21586768060004418382768846953218898097811645856967610668172909353327391316901;
    uint256 constant IC18y = 10514455441948284589051043475930082308509271373932887991546222626071501033407;
    
    uint256 constant IC19x = 2392656184367126925132158118676707292078126620850372836414988932201662789665;
    uint256 constant IC19y = 8551675675580919246512261826382401717444302959806820118539032026109964437235;
    
    uint256 constant IC20x = 3485638666119984563318499138663855486813773650632368935374228818060738313714;
    uint256 constant IC20y = 15113051599250974540634245167200990573159735974935822832024171858754371515998;
    
    uint256 constant IC21x = 20774647562521457188120946965867284344159734241867742533121884013171358887588;
    uint256 constant IC21y = 13058779546476946047434379816113362206115715492577124285658180500537432189861;
    
 
    // Memory data
    uint16 constant pVk = 0;
    uint16 constant pPairing = 128;

    uint16 constant pLastMem = 896;

    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[21] calldata _pubSignals) public view returns (bool) {
        assembly {
            function checkField(v) {
                if iszero(lt(v, r)) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }
            
            // G1 function to multiply a G1 value(x,y) to value in an address
            function g1_mulAccC(pR, x, y, s) {
                let success
                let mIn := mload(0x40)
                mstore(mIn, x)
                mstore(add(mIn, 32), y)
                mstore(add(mIn, 64), s)

                success := staticcall(sub(gas(), 2000), 7, mIn, 96, mIn, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }

                mstore(add(mIn, 64), mload(pR))
                mstore(add(mIn, 96), mload(add(pR, 32)))

                success := staticcall(sub(gas(), 2000), 6, mIn, 128, pR, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }

            function checkPairing(pA, pB, pC, pubSignals, pMem) -> isOk {
                let _pPairing := add(pMem, pPairing)
                let _pVk := add(pMem, pVk)

                mstore(_pVk, IC0x)
                mstore(add(_pVk, 32), IC0y)

                // Compute the linear combination vk_x
                
                g1_mulAccC(_pVk, IC1x, IC1y, calldataload(add(pubSignals, 0)))
                
                g1_mulAccC(_pVk, IC2x, IC2y, calldataload(add(pubSignals, 32)))
                
                g1_mulAccC(_pVk, IC3x, IC3y, calldataload(add(pubSignals, 64)))
                
                g1_mulAccC(_pVk, IC4x, IC4y, calldataload(add(pubSignals, 96)))
                
                g1_mulAccC(_pVk, IC5x, IC5y, calldataload(add(pubSignals, 128)))
                
                g1_mulAccC(_pVk, IC6x, IC6y, calldataload(add(pubSignals, 160)))
                
                g1_mulAccC(_pVk, IC7x, IC7y, calldataload(add(pubSignals, 192)))
                
                g1_mulAccC(_pVk, IC8x, IC8y, calldataload(add(pubSignals, 224)))
                
                g1_mulAccC(_pVk, IC9x, IC9y, calldataload(add(pubSignals, 256)))
                
                g1_mulAccC(_pVk, IC10x, IC10y, calldataload(add(pubSignals, 288)))
                
                g1_mulAccC(_pVk, IC11x, IC11y, calldataload(add(pubSignals, 320)))
                
                g1_mulAccC(_pVk, IC12x, IC12y, calldataload(add(pubSignals, 352)))
                
                g1_mulAccC(_pVk, IC13x, IC13y, calldataload(add(pubSignals, 384)))
                
                g1_mulAccC(_pVk, IC14x, IC14y, calldataload(add(pubSignals, 416)))
                
                g1_mulAccC(_pVk, IC15x, IC15y, calldataload(add(pubSignals, 448)))
                
                g1_mulAccC(_pVk, IC16x, IC16y, calldataload(add(pubSignals, 480)))
                
                g1_mulAccC(_pVk, IC17x, IC17y, calldataload(add(pubSignals, 512)))
                
                g1_mulAccC(_pVk, IC18x, IC18y, calldataload(add(pubSignals, 544)))
                
                g1_mulAccC(_pVk, IC19x, IC19y, calldataload(add(pubSignals, 576)))
                
                g1_mulAccC(_pVk, IC20x, IC20y, calldataload(add(pubSignals, 608)))
                
                g1_mulAccC(_pVk, IC21x, IC21y, calldataload(add(pubSignals, 640)))
                

                // -A
                mstore(_pPairing, calldataload(pA))
                mstore(add(_pPairing, 32), mod(sub(q, calldataload(add(pA, 32))), q))

                // B
                mstore(add(_pPairing, 64), calldataload(pB))
                mstore(add(_pPairing, 96), calldataload(add(pB, 32)))
                mstore(add(_pPairing, 128), calldataload(add(pB, 64)))
                mstore(add(_pPairing, 160), calldataload(add(pB, 96)))

                // alpha1
                mstore(add(_pPairing, 192), alphax)
                mstore(add(_pPairing, 224), alphay)

                // beta2
                mstore(add(_pPairing, 256), betax1)
                mstore(add(_pPairing, 288), betax2)
                mstore(add(_pPairing, 320), betay1)
                mstore(add(_pPairing, 352), betay2)

                // vk_x
                mstore(add(_pPairing, 384), mload(add(pMem, pVk)))
                mstore(add(_pPairing, 416), mload(add(pMem, add(pVk, 32))))


                // gamma2
                mstore(add(_pPairing, 448), gammax1)
                mstore(add(_pPairing, 480), gammax2)
                mstore(add(_pPairing, 512), gammay1)
                mstore(add(_pPairing, 544), gammay2)

                // C
                mstore(add(_pPairing, 576), calldataload(pC))
                mstore(add(_pPairing, 608), calldataload(add(pC, 32)))

                // delta2
                mstore(add(_pPairing, 640), deltax1)
                mstore(add(_pPairing, 672), deltax2)
                mstore(add(_pPairing, 704), deltay1)
                mstore(add(_pPairing, 736), deltay2)


                let success := staticcall(sub(gas(), 2000), 8, _pPairing, 768, _pPairing, 0x20)

                isOk := and(success, mload(_pPairing))
            }

            let pMem := mload(0x40)
            mstore(0x40, add(pMem, pLastMem))

            // Validate that all evaluations ∈ F
            
            checkField(calldataload(add(_pubSignals, 0)))
            
            checkField(calldataload(add(_pubSignals, 32)))
            
            checkField(calldataload(add(_pubSignals, 64)))
            
            checkField(calldataload(add(_pubSignals, 96)))
            
            checkField(calldataload(add(_pubSignals, 128)))
            
            checkField(calldataload(add(_pubSignals, 160)))
            
            checkField(calldataload(add(_pubSignals, 192)))
            
            checkField(calldataload(add(_pubSignals, 224)))
            
            checkField(calldataload(add(_pubSignals, 256)))
            
            checkField(calldataload(add(_pubSignals, 288)))
            
            checkField(calldataload(add(_pubSignals, 320)))
            
            checkField(calldataload(add(_pubSignals, 352)))
            
            checkField(calldataload(add(_pubSignals, 384)))
            
            checkField(calldataload(add(_pubSignals, 416)))
            
            checkField(calldataload(add(_pubSignals, 448)))
            
            checkField(calldataload(add(_pubSignals, 480)))
            
            checkField(calldataload(add(_pubSignals, 512)))
            
            checkField(calldataload(add(_pubSignals, 544)))
            
            checkField(calldataload(add(_pubSignals, 576)))
            
            checkField(calldataload(add(_pubSignals, 608)))
            
            checkField(calldataload(add(_pubSignals, 640)))
            

            // Validate all evaluations
            let isValid := checkPairing(_pA, _pB, _pC, _pubSignals, pMem)

            mstore(0, isValid)
             return(0, 0x20)
         }
     }
 }

contract SellerGroth16Verifier {
    // Scalar field size
    uint256 constant r    = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    // Base field size
    uint256 constant q   = 21888242871839275222246405745257275088696311157297823662689037894645226208583;

    // Verification Key data
    uint256 constant alphax  = 9558154569057687910155066790807843586264866788725165306376439159686043860484;
    uint256 constant alphay  = 8467161811102755870419299641738485461280346483277913714923198680654603013580;
    uint256 constant betax1  = 8165854546119996019986441374220718462827328333400728922869935364005311628700;
    uint256 constant betax2  = 8561360471515468943447104844894630781462849461902564771004226573362759908078;
    uint256 constant betay1  = 6166000119455403104327240445964801584877082810716867893948105530934747705724;
    uint256 constant betay2  = 12468158836980837244132487867050283031124523173280279224936374347729504620472;
    uint256 constant gammax1 = 11559732032986387107991004021392285783925812861821192530917403151452391805634;
    uint256 constant gammax2 = 10857046999023057135944570762232829481370756359578518086990519993285655852781;
    uint256 constant gammay1 = 4082367875863433681332203403145435568316851327593401208105741076214120093531;
    uint256 constant gammay2 = 8495653923123431417604973247489272438418190587263600148770280649306958101930;
    uint256 constant deltax1 = 8949323021986514653052506133477898018907789146481065125471569471662172877366;
    uint256 constant deltax2 = 6109053354100403849113538371565923019426514261848661679623165143930603205636;
    uint256 constant deltay1 = 10863932467835845489023276818476295195398257547058997651238802233916849343754;
    uint256 constant deltay2 = 11799213374232903569176096524901509918587720400082414193372890493624607103978;

    
    uint256 constant IC0x = 20489570732675957206986986221089043832215901053765598149623344202793586874653;
    uint256 constant IC0y = 2458494219074463088433928033747470648123011443145530221873877251439778762441;
    
    uint256 constant IC1x = 21521974356105738158799565560473927005804086156396893302793869230566247605439;
    uint256 constant IC1y = 2968612371610728204726579073969995557163033516179037846287847448619981925181;
    
    uint256 constant IC2x = 10264597525654961564144217190871597271072598566563573667716576097503342791837;
    uint256 constant IC2y = 10173821223020845050834732308841325532097106410257614137821537798827643797139;
    
    uint256 constant IC3x = 12996961290518460409124882627835771018046402231657388918580280407849430013052;
    uint256 constant IC3y = 5407000128385727190770087235036841286017728246089870055384263196590130326585;
    
    uint256 constant IC4x = 1791753945275069552824486802949743718991677531261761064512600023114512071133;
    uint256 constant IC4y = 9395692678201090560875619489437955820328184883545323213538821278625167154573;
    
    uint256 constant IC5x = 20377859548691633857963739328785851430143859695737252058474169563778960204642;
    uint256 constant IC5y = 2342294904486827632580218192466123559260304580864632543334806651974059811926;
    
    uint256 constant IC6x = 17966777182839138678442064852490031071099829359163412553713038634662454085646;
    uint256 constant IC6y = 18382413744192009312734830465066526570465847165264636263164265813048433354916;
    
    uint256 constant IC7x = 5147050216742726675215851475465563968326533603249399837354111489241155938111;
    uint256 constant IC7y = 21365493154257755731568762030948858657799299069046148603813103773620369173536;
    
    uint256 constant IC8x = 17661013743201909615266113553069611294457186666349387519575043986514018446813;
    uint256 constant IC8y = 541558737293599040454049894602122064588212686372280671012818366595703661248;
    
    uint256 constant IC9x = 16606256324951964883301195697067084840690964622664598136322593519577446513673;
    uint256 constant IC9y = 20928836634867629625611132030834300101364457981112433477305612201018319734059;
    
    uint256 constant IC10x = 3413638625964744215371979264943892493872248161181280756690772490836196684480;
    uint256 constant IC10y = 16143131239386218370142834136979742881781311408462503447365009101280955671792;
    
    uint256 constant IC11x = 21168654980330239219166738409630883636349578937646918215060877496123789897413;
    uint256 constant IC11y = 1856158231465683586015762383159837307053405206231052362967532224647459832807;
    
    uint256 constant IC12x = 8727128106042531067332786943321046408602489619837864158280994954880012976565;
    uint256 constant IC12y = 6565125959095228270340017226675027591798027987684632404211268257117575462573;
    
    uint256 constant IC13x = 12320943556367013602559492626558186507878149799471966391457919021186473808402;
    uint256 constant IC13y = 8964324933581699635444013660405556014631074160213447629637206193392331132206;
    
    uint256 constant IC14x = 15847045282447316847538169311080900793129566213358030472667237187188912707720;
    uint256 constant IC14y = 6618951086651258031395667344525091332890054839438911878863740360089854603444;
    
    uint256 constant IC15x = 4864413248419657377930633999842484951854163937907254446787969170181093134448;
    uint256 constant IC15y = 4671598618229748880985513096746500182100876705833032310309742481832999594882;
    
    uint256 constant IC16x = 17231018474510150720474099600161020206361939104535811342411754175917487763479;
    uint256 constant IC16y = 6493244832702662897821118869203603498341046138759910098552486006653928655596;
    
    uint256 constant IC17x = 12477395266537852488381166227328433422608950631164806785725070575384671447587;
    uint256 constant IC17y = 20794577369746738833630108671669300648987779429408751968326182949232382867960;
    
    uint256 constant IC18x = 11979113743438443393658821089234051857343121708665325587790123470736593254507;
    uint256 constant IC18y = 2863907003882296218488259723176169104619647062843936402227905518721798273555;
    
    uint256 constant IC19x = 5377314556102350817257675541160206654625990807565758770116814763580654296094;
    uint256 constant IC19y = 2485211200835525745364339740353202622872257852895077530705201834037413946712;
    
    uint256 constant IC20x = 1302880728208090209043267146711444034655761616398675281894851018920384201889;
    uint256 constant IC20y = 3996054623989697507065818523608382522937265596839181444375458645060176760495;
    
    uint256 constant IC21x = 18364897862050743553439488210448852339007676170472379762176289365007804408548;
    uint256 constant IC21y = 9230623613727736611954045609051342381639248381921728997675819422657185344523;
    
    uint256 constant IC22x = 20571866795590550534545973835767671637398203530716870541582819033210601725421;
    uint256 constant IC22y = 9969821864718979206474458405461631068687988296302989329638813177068294224436;
    
 
    // Memory data
    uint16 constant pVk = 0;
    uint16 constant pPairing = 128;

    uint16 constant pLastMem = 896;

    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[22] calldata _pubSignals) public view returns (bool) {
        assembly {
            function checkField(v) {
                if iszero(lt(v, r)) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }
            
            // G1 function to multiply a G1 value(x,y) to value in an address
            function g1_mulAccC(pR, x, y, s) {
                let success
                let mIn := mload(0x40)
                mstore(mIn, x)
                mstore(add(mIn, 32), y)
                mstore(add(mIn, 64), s)

                success := staticcall(sub(gas(), 2000), 7, mIn, 96, mIn, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }

                mstore(add(mIn, 64), mload(pR))
                mstore(add(mIn, 96), mload(add(pR, 32)))

                success := staticcall(sub(gas(), 2000), 6, mIn, 128, pR, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }

            function checkPairing(pA, pB, pC, pubSignals, pMem) -> isOk {
                let _pPairing := add(pMem, pPairing)
                let _pVk := add(pMem, pVk)

                mstore(_pVk, IC0x)
                mstore(add(_pVk, 32), IC0y)

                // Compute the linear combination vk_x
                
                g1_mulAccC(_pVk, IC1x, IC1y, calldataload(add(pubSignals, 0)))
                
                g1_mulAccC(_pVk, IC2x, IC2y, calldataload(add(pubSignals, 32)))
                
                g1_mulAccC(_pVk, IC3x, IC3y, calldataload(add(pubSignals, 64)))
                
                g1_mulAccC(_pVk, IC4x, IC4y, calldataload(add(pubSignals, 96)))
                
                g1_mulAccC(_pVk, IC5x, IC5y, calldataload(add(pubSignals, 128)))
                
                g1_mulAccC(_pVk, IC6x, IC6y, calldataload(add(pubSignals, 160)))
                
                g1_mulAccC(_pVk, IC7x, IC7y, calldataload(add(pubSignals, 192)))
                
                g1_mulAccC(_pVk, IC8x, IC8y, calldataload(add(pubSignals, 224)))
                
                g1_mulAccC(_pVk, IC9x, IC9y, calldataload(add(pubSignals, 256)))
                
                g1_mulAccC(_pVk, IC10x, IC10y, calldataload(add(pubSignals, 288)))
                
                g1_mulAccC(_pVk, IC11x, IC11y, calldataload(add(pubSignals, 320)))
                
                g1_mulAccC(_pVk, IC12x, IC12y, calldataload(add(pubSignals, 352)))
                
                g1_mulAccC(_pVk, IC13x, IC13y, calldataload(add(pubSignals, 384)))
                
                g1_mulAccC(_pVk, IC14x, IC14y, calldataload(add(pubSignals, 416)))
                
                g1_mulAccC(_pVk, IC15x, IC15y, calldataload(add(pubSignals, 448)))
                
                g1_mulAccC(_pVk, IC16x, IC16y, calldataload(add(pubSignals, 480)))
                
                g1_mulAccC(_pVk, IC17x, IC17y, calldataload(add(pubSignals, 512)))
                
                g1_mulAccC(_pVk, IC18x, IC18y, calldataload(add(pubSignals, 544)))
                
                g1_mulAccC(_pVk, IC19x, IC19y, calldataload(add(pubSignals, 576)))
                
                g1_mulAccC(_pVk, IC20x, IC20y, calldataload(add(pubSignals, 608)))
                
                g1_mulAccC(_pVk, IC21x, IC21y, calldataload(add(pubSignals, 640)))
                
                g1_mulAccC(_pVk, IC22x, IC22y, calldataload(add(pubSignals, 672)))
                

                // -A
                mstore(_pPairing, calldataload(pA))
                mstore(add(_pPairing, 32), mod(sub(q, calldataload(add(pA, 32))), q))

                // B
                mstore(add(_pPairing, 64), calldataload(pB))
                mstore(add(_pPairing, 96), calldataload(add(pB, 32)))
                mstore(add(_pPairing, 128), calldataload(add(pB, 64)))
                mstore(add(_pPairing, 160), calldataload(add(pB, 96)))

                // alpha1
                mstore(add(_pPairing, 192), alphax)
                mstore(add(_pPairing, 224), alphay)

                // beta2
                mstore(add(_pPairing, 256), betax1)
                mstore(add(_pPairing, 288), betax2)
                mstore(add(_pPairing, 320), betay1)
                mstore(add(_pPairing, 352), betay2)

                // vk_x
                mstore(add(_pPairing, 384), mload(add(pMem, pVk)))
                mstore(add(_pPairing, 416), mload(add(pMem, add(pVk, 32))))


                // gamma2
                mstore(add(_pPairing, 448), gammax1)
                mstore(add(_pPairing, 480), gammax2)
                mstore(add(_pPairing, 512), gammay1)
                mstore(add(_pPairing, 544), gammay2)

                // C
                mstore(add(_pPairing, 576), calldataload(pC))
                mstore(add(_pPairing, 608), calldataload(add(pC, 32)))

                // delta2
                mstore(add(_pPairing, 640), deltax1)
                mstore(add(_pPairing, 672), deltax2)
                mstore(add(_pPairing, 704), deltay1)
                mstore(add(_pPairing, 736), deltay2)


                let success := staticcall(sub(gas(), 2000), 8, _pPairing, 768, _pPairing, 0x20)

                isOk := and(success, mload(_pPairing))
            }

            let pMem := mload(0x40)
            mstore(0x40, add(pMem, pLastMem))

            // Validate that all evaluations ∈ F
            
            checkField(calldataload(add(_pubSignals, 0)))
            
            checkField(calldataload(add(_pubSignals, 32)))
            
            checkField(calldataload(add(_pubSignals, 64)))
            
            checkField(calldataload(add(_pubSignals, 96)))
            
            checkField(calldataload(add(_pubSignals, 128)))
            
            checkField(calldataload(add(_pubSignals, 160)))
            
            checkField(calldataload(add(_pubSignals, 192)))
            
            checkField(calldataload(add(_pubSignals, 224)))
            
            checkField(calldataload(add(_pubSignals, 256)))
            
            checkField(calldataload(add(_pubSignals, 288)))
            
            checkField(calldataload(add(_pubSignals, 320)))
            
            checkField(calldataload(add(_pubSignals, 352)))
            
            checkField(calldataload(add(_pubSignals, 384)))
            
            checkField(calldataload(add(_pubSignals, 416)))
            
            checkField(calldataload(add(_pubSignals, 448)))
            
            checkField(calldataload(add(_pubSignals, 480)))
            
            checkField(calldataload(add(_pubSignals, 512)))
            
            checkField(calldataload(add(_pubSignals, 544)))
            
            checkField(calldataload(add(_pubSignals, 576)))
            
            checkField(calldataload(add(_pubSignals, 608)))
            
            checkField(calldataload(add(_pubSignals, 640)))
            
            checkField(calldataload(add(_pubSignals, 672)))
            

            // Validate all evaluations
            let isValid := checkPairing(_pA, _pB, _pC, _pubSignals, pMem)

            mstore(0, isValid)
             return(0, 0x20)
         }
     }
 }

contract BuyerGroth16Verifier {
    // Scalar field size
    uint256 constant r    = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    // Base field size
    uint256 constant q   = 21888242871839275222246405745257275088696311157297823662689037894645226208583;

    // Verification Key data
    uint256 constant alphax  = 9558154569057687910155066790807843586264866788725165306376439159686043860484;
    uint256 constant alphay  = 8467161811102755870419299641738485461280346483277913714923198680654603013580;
    uint256 constant betax1  = 8165854546119996019986441374220718462827328333400728922869935364005311628700;
    uint256 constant betax2  = 8561360471515468943447104844894630781462849461902564771004226573362759908078;
    uint256 constant betay1  = 6166000119455403104327240445964801584877082810716867893948105530934747705724;
    uint256 constant betay2  = 12468158836980837244132487867050283031124523173280279224936374347729504620472;
    uint256 constant gammax1 = 11559732032986387107991004021392285783925812861821192530917403151452391805634;
    uint256 constant gammax2 = 10857046999023057135944570762232829481370756359578518086990519993285655852781;
    uint256 constant gammay1 = 4082367875863433681332203403145435568316851327593401208105741076214120093531;
    uint256 constant gammay2 = 8495653923123431417604973247489272438418190587263600148770280649306958101930;
    uint256 constant deltax1 = 19963709965757712119605978435873795848035342257945602750843350413217615168068;
    uint256 constant deltax2 = 16474450457865249037610390050083660700212306893807829493213362046354002024752;
    uint256 constant deltay1 = 16588707627357018244182774195680931846192404537514285293632994398819893999865;
    uint256 constant deltay2 = 20133079587126494072907724255568400982077057449191840545161045646715924456168;

    
    uint256 constant IC0x = 5402413710840462167996965725722654590776935734196419909897323098146277536628;
    uint256 constant IC0y = 1869310704885035074925512252571730538246083754692452632678373863954049927391;
    
    uint256 constant IC1x = 19796526912330002583376582134763029492728759426799482628597816512551992426373;
    uint256 constant IC1y = 3388265410785411547477015551695769373711113177907250183914752002544362478431;
    
    uint256 constant IC2x = 18216273841577769915693507580575797767598330522775938855533478560549986647034;
    uint256 constant IC2y = 9826044326483771627360675111241862227131763010487465627686415060684443668002;
    
    uint256 constant IC3x = 7042120005523163912710842664527959763732268575290131572593067358691556562284;
    uint256 constant IC3y = 16026724654769279365227380018737857158381384292924664784855640801306426685878;
    
    uint256 constant IC4x = 17604176876727970471166589200975408758910975668912638453043394168992544692695;
    uint256 constant IC4y = 733517971047052303996426044647375581303070240089812341588916654417000357522;
    
    uint256 constant IC5x = 21066534298082971814262784798229715215730238127848714857082342142512762677728;
    uint256 constant IC5y = 82647440405805384613589995150178048507307651914262934915348553162635601386;
    
    uint256 constant IC6x = 9471488258388939714324425023475054870601787476158980410252816760351114085061;
    uint256 constant IC6y = 3416662245513486305091481024106283397204200971667381413674724602708755848341;
    
    uint256 constant IC7x = 4587128926421802476541539861148453100594130101367362544688641327537189360082;
    uint256 constant IC7y = 18292137158098647818114881992411328655606410375720642716647625847846270263354;
    
    uint256 constant IC8x = 8959005046763127136142423860166249966835083865419353426919717098247369450680;
    uint256 constant IC8y = 15236572713112620285273418897963729996441617236223207741581627220726829666296;
    
    uint256 constant IC9x = 5631279397185762526424179886512255735218465650842486305957112651125711645859;
    uint256 constant IC9y = 20529504131298566802472984315011502558529109303418177445710435776472297068266;
    
    uint256 constant IC10x = 6171609390194674972362567353229648756576329176449691017381114361770399890692;
    uint256 constant IC10y = 20831891110111038500042040911879044059785404173345417834552902137725533808109;
    
    uint256 constant IC11x = 21471339597164366741300913389010698389482590995428035686828444733258282228424;
    uint256 constant IC11y = 6207998570041624200903516572972491713363974944872978582553346476091817280421;
    
    uint256 constant IC12x = 5597601797238482275341126202008992206088211670899087766650570563237792842160;
    uint256 constant IC12y = 3251849848548342121839482523746557643967740161255980936091993250319841437659;
    
    uint256 constant IC13x = 919126577878703875497608045712621042267088406900564379607653531132374829231;
    uint256 constant IC13y = 10278266212528042887587009884567520634791682880792477720419772734451299353188;
    
    uint256 constant IC14x = 12002141551249455784697217431453275747867706646003898433031472952302342881649;
    uint256 constant IC14y = 11546330580535845242715705587239387706682389823593756961359979694261774151853;
    
    uint256 constant IC15x = 18819248106637187897309016940872510701681399709828348791648624470257050451559;
    uint256 constant IC15y = 20918640197070628217542379691012089905125333745476219164833952823380338740541;
    
    uint256 constant IC16x = 14444643541103016714697764694826320995400383369088949958301658712702230167167;
    uint256 constant IC16y = 9742546078656429621341783033628840409745363098792146221625917757508607028883;
    
    uint256 constant IC17x = 2109911262538738642051912159801870972112215308699801161889281486069663268051;
    uint256 constant IC17y = 16245727733900171701490377691475416894532166058052398247668224491338309210824;
    
    uint256 constant IC18x = 21586768060004418382768846953218898097811645856967610668172909353327391316901;
    uint256 constant IC18y = 10514455441948284589051043475930082308509271373932887991546222626071501033407;
    
    uint256 constant IC19x = 2392656184367126925132158118676707292078126620850372836414988932201662789665;
    uint256 constant IC19y = 8551675675580919246512261826382401717444302959806820118539032026109964437235;
    
    uint256 constant IC20x = 3485638666119984563318499138663855486813773650632368935374228818060738313714;
    uint256 constant IC20y = 15113051599250974540634245167200990573159735974935822832024171858754371515998;
    
    uint256 constant IC21x = 20774647562521457188120946965867284344159734241867742533121884013171358887588;
    uint256 constant IC21y = 13058779546476946047434379816113362206115715492577124285658180500537432189861;
    
 
    // Memory data
    uint16 constant pVk = 0;
    uint16 constant pPairing = 128;

    uint16 constant pLastMem = 896;

    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[21] calldata _pubSignals) public view returns (bool) {
        assembly {
            function checkField(v) {
                if iszero(lt(v, r)) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }
            
            // G1 function to multiply a G1 value(x,y) to value in an address
            function g1_mulAccC(pR, x, y, s) {
                let success
                let mIn := mload(0x40)
                mstore(mIn, x)
                mstore(add(mIn, 32), y)
                mstore(add(mIn, 64), s)

                success := staticcall(sub(gas(), 2000), 7, mIn, 96, mIn, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }

                mstore(add(mIn, 64), mload(pR))
                mstore(add(mIn, 96), mload(add(pR, 32)))

                success := staticcall(sub(gas(), 2000), 6, mIn, 128, pR, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }

            function checkPairing(pA, pB, pC, pubSignals, pMem) -> isOk {
                let _pPairing := add(pMem, pPairing)
                let _pVk := add(pMem, pVk)

                mstore(_pVk, IC0x)
                mstore(add(_pVk, 32), IC0y)

                // Compute the linear combination vk_x
                
                g1_mulAccC(_pVk, IC1x, IC1y, calldataload(add(pubSignals, 0)))
                
                g1_mulAccC(_pVk, IC2x, IC2y, calldataload(add(pubSignals, 32)))
                
                g1_mulAccC(_pVk, IC3x, IC3y, calldataload(add(pubSignals, 64)))
                
                g1_mulAccC(_pVk, IC4x, IC4y, calldataload(add(pubSignals, 96)))
                
                g1_mulAccC(_pVk, IC5x, IC5y, calldataload(add(pubSignals, 128)))
                
                g1_mulAccC(_pVk, IC6x, IC6y, calldataload(add(pubSignals, 160)))
                
                g1_mulAccC(_pVk, IC7x, IC7y, calldataload(add(pubSignals, 192)))
                
                g1_mulAccC(_pVk, IC8x, IC8y, calldataload(add(pubSignals, 224)))
                
                g1_mulAccC(_pVk, IC9x, IC9y, calldataload(add(pubSignals, 256)))
                
                g1_mulAccC(_pVk, IC10x, IC10y, calldataload(add(pubSignals, 288)))
                
                g1_mulAccC(_pVk, IC11x, IC11y, calldataload(add(pubSignals, 320)))
                
                g1_mulAccC(_pVk, IC12x, IC12y, calldataload(add(pubSignals, 352)))
                
                g1_mulAccC(_pVk, IC13x, IC13y, calldataload(add(pubSignals, 384)))
                
                g1_mulAccC(_pVk, IC14x, IC14y, calldataload(add(pubSignals, 416)))
                
                g1_mulAccC(_pVk, IC15x, IC15y, calldataload(add(pubSignals, 448)))
                
                g1_mulAccC(_pVk, IC16x, IC16y, calldataload(add(pubSignals, 480)))
                
                g1_mulAccC(_pVk, IC17x, IC17y, calldataload(add(pubSignals, 512)))
                
                g1_mulAccC(_pVk, IC18x, IC18y, calldataload(add(pubSignals, 544)))
                
                g1_mulAccC(_pVk, IC19x, IC19y, calldataload(add(pubSignals, 576)))
                
                g1_mulAccC(_pVk, IC20x, IC20y, calldataload(add(pubSignals, 608)))
                
                g1_mulAccC(_pVk, IC21x, IC21y, calldataload(add(pubSignals, 640)))
                

                // -A
                mstore(_pPairing, calldataload(pA))
                mstore(add(_pPairing, 32), mod(sub(q, calldataload(add(pA, 32))), q))

                // B
                mstore(add(_pPairing, 64), calldataload(pB))
                mstore(add(_pPairing, 96), calldataload(add(pB, 32)))
                mstore(add(_pPairing, 128), calldataload(add(pB, 64)))
                mstore(add(_pPairing, 160), calldataload(add(pB, 96)))

                // alpha1
                mstore(add(_pPairing, 192), alphax)
                mstore(add(_pPairing, 224), alphay)

                // beta2
                mstore(add(_pPairing, 256), betax1)
                mstore(add(_pPairing, 288), betax2)
                mstore(add(_pPairing, 320), betay1)
                mstore(add(_pPairing, 352), betay2)

                // vk_x
                mstore(add(_pPairing, 384), mload(add(pMem, pVk)))
                mstore(add(_pPairing, 416), mload(add(pMem, add(pVk, 32))))


                // gamma2
                mstore(add(_pPairing, 448), gammax1)
                mstore(add(_pPairing, 480), gammax2)
                mstore(add(_pPairing, 512), gammay1)
                mstore(add(_pPairing, 544), gammay2)

                // C
                mstore(add(_pPairing, 576), calldataload(pC))
                mstore(add(_pPairing, 608), calldataload(add(pC, 32)))

                // delta2
                mstore(add(_pPairing, 640), deltax1)
                mstore(add(_pPairing, 672), deltax2)
                mstore(add(_pPairing, 704), deltay1)
                mstore(add(_pPairing, 736), deltay2)


                let success := staticcall(sub(gas(), 2000), 8, _pPairing, 768, _pPairing, 0x20)

                isOk := and(success, mload(_pPairing))
            }

            let pMem := mload(0x40)
            mstore(0x40, add(pMem, pLastMem))

            // Validate that all evaluations ∈ F
            
            checkField(calldataload(add(_pubSignals, 0)))
            
            checkField(calldataload(add(_pubSignals, 32)))
            
            checkField(calldataload(add(_pubSignals, 64)))
            
            checkField(calldataload(add(_pubSignals, 96)))
            
            checkField(calldataload(add(_pubSignals, 128)))
            
            checkField(calldataload(add(_pubSignals, 160)))
            
            checkField(calldataload(add(_pubSignals, 192)))
            
            checkField(calldataload(add(_pubSignals, 224)))
            
            checkField(calldataload(add(_pubSignals, 256)))
            
            checkField(calldataload(add(_pubSignals, 288)))
            
            checkField(calldataload(add(_pubSignals, 320)))
            
            checkField(calldataload(add(_pubSignals, 352)))
            
            checkField(calldataload(add(_pubSignals, 384)))
            
            checkField(calldataload(add(_pubSignals, 416)))
            
            checkField(calldataload(add(_pubSignals, 448)))
            
            checkField(calldataload(add(_pubSignals, 480)))
            
            checkField(calldataload(add(_pubSignals, 512)))
            
            checkField(calldataload(add(_pubSignals, 544)))
            
            checkField(calldataload(add(_pubSignals, 576)))
            
            checkField(calldataload(add(_pubSignals, 608)))
            
            checkField(calldataload(add(_pubSignals, 640)))
            

            // Validate all evaluations
            let isValid := checkPairing(_pA, _pB, _pC, _pubSignals, pMem)

            mstore(0, isValid)
             return(0, 0x20)
         }
     }
 }

/*//////////////////////////////////////////////////////////////
                  GENERATED PROOFS (snarkjs groth16 prove)
//////////////////////////////////////////////////////////////*/

struct Groth16Proof {
    uint256[2] a;
    uint256[2][2] b;
    uint256[2] c;
    uint256[] signals;
}

/// @dev Real BN254 Groth16 proofs (pA, pB, pC) in the order the snarkjs verifiers expect (`pB` is already
/// coordinate-swapped), one per `ZkEmailGroth16Verifier` kind. The signals follow the adapter layout: DKIM key
/// hash, email nullifier, timestamp, subject address, domain, `To`, event name and date, then seat or hint fields.
library RealProofs {
    function listing() internal pure returns (Groth16Proof memory p) {
        p.a[0] = 0x0a3ee8f7979eac0e78b634fa29fe40923353780310d372c91fbd222a67778a10;
        p.a[1] = 0x201b966c43b4609d45b8501d86243ec655aa9dead88ac50d5ca5a932e9320b96;
        p.b[0][0] = 0x1081ad484380699759d340b132e72dac3c20c0367980fc780e8fd2a8696883f6;
        p.b[0][1] = 0x034f37c1a167f1c308ad8b3470f1c3c480ce5f3e1e997d9f6db1716104a04005;
        p.b[1][0] = 0x2b2fdb6c7bb5a949f2b1604792bd183227a71cda5178f50723f5ecc2f48b211e;
        p.b[1][1] = 0x0027e79a881551ab9eca4937de08757a1300bab5212428b5aa7ac57a3f230c0d;
        p.c[0] = 0x0d8f91044a8c5c7c5b5ca9e97051a5b11b0533232d1652e11ecbaf96b81c16ba;
        p.c[1] = 0x21f17a53c668ff938dd339537327e29f6c47a68e9cf9fbfce0e6ac8af2b9bd96;
        p.signals = new uint256[](21);
        p.signals[0] = 0x000000001f2e3d4c5b6a79880123456789abcdef0123456789abcdef01234567;
        p.signals[1] = 0x0a11ce0000000000000000000000000000000000000000000000000000000001;
        p.signals[2] = 0x000000000000000000000000000000000000000000000000000000006a27d930;
        p.signals[3] = 0x00000000000000000000000000000000000000000000000000000000005e11e2;
        p.signals[4] = 0x000000000000000000006d6f632e72657473616d74656b6369742e6c69616d65;
        p.signals[5] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[6] = 0x00000000000000000000000000006d6f632e656c706d6178654072656c6c6573;
        p.signals[7] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[8] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[9] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[10] = 0x006f5420656d6954206e69747469755120656854203a6e61797242206863615a;
        p.signals[11] = 0x0000000000000000000000000000000000000000000000000000000000007275;
        p.signals[12] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[13] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[14] = 0x003d32453d2036323032202c3032206e754a2032413d30383d32453d20746153;
        p.signals[15] = 0x000000000000000000000000000000000000004d502030333a372032413d3038;
        p.signals[16] = 0x0000000000000000000000000000000000000000000000000000000000323131;
        p.signals[17] = 0x0000000000000000000000000000000000000000000000000000000000003431;
        p.signals[18] = 0x0000000000000000000000000000000000000000000000000000000000000037;
        p.signals[19] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[20] = 0x0000000000000000000000000000000000000000000000000000000000746150;
    }

    function seller() internal pure returns (Groth16Proof memory p) {
        p.a[0] = 0x1bbfcbe2ed80eed48d54975972ced3674450e71a824de11249d79e04ff56d394;
        p.a[1] = 0x02cd304f7ce2f2549ad3b608fd1f9a58b8bf2a2e3c5482e663fb62cee2a1005f;
        p.b[0][0] = 0x2c4e6005432c16115a44b1e6b82768a7f2467ce6981d937e343d8c9027c6fe2f;
        p.b[0][1] = 0x1d0321366404117e939d8b69de032627fa7eea8a1b1274045004daa057d9fb70;
        p.b[1][0] = 0x0b021c00190d0305f1bcb730e86181e96351ccfcd063d830ee35f7eae1eeeece;
        p.b[1][1] = 0x0aa283e38ea1981d53ba5012867edb3ead0e5d224bc494c20407515b241b08fb;
        p.c[0] = 0x25d938017ef2633d4f2c00140d4d60bddfe7c74e00f6abf84b0ecaca48293c35;
        p.c[1] = 0x12b64b7ecc0273d94771d1ee140c6db9c3d4f420fdc431eb12f65661277cfbb9;
        p.signals = new uint256[](22);
        p.signals[0] = 0x000000001f2e3d4c5b6a79880123456789abcdef0123456789abcdef01234567;
        p.signals[1] = 0x0a11ce0000000000000000000000000000000000000000000000000000000002;
        p.signals[2] = 0x000000000000000000000000000000000000000000000000000000006a27e7b8;
        p.signals[3] = 0x00000000000000000000000000000000000000000000000000000000005e11e2;
        p.signals[4] = 0x000000000000000000006d6f632e72657473616d74656b6369742e6c69616d65;
        p.signals[5] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[6] = 0x00000000000000000000000000006d6f632e656c706d6178654072656c6c6573;
        p.signals[7] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[8] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[9] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[10] = 0x006f5420656d6954206e69747469755120656854203a6e61797242206863615a;
        p.signals[11] = 0x0000000000000000000000000000000000000000000000000000000000007275;
        p.signals[12] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[13] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[14] = 0x003d32453d2036323032202c3032206e754a2032413d30383d32453d20746153;
        p.signals[15] = 0x000000000000000000000000000000000000004d502030333a372032413d3038;
        p.signals[16] = 0x0000000000000000000000000000000000006d6f632e656c706d617865402a66;
        p.signals[17] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[18] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[19] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[20] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[21] = 0x0000000000000000000000000000000000000000000000000000000000000000;
    }

    function buyer() internal pure returns (Groth16Proof memory p) {
        p.a[0] = 0x21d0c915cb77d2a866efa169fe0fb3a0c4fad75b7a56708df1a4015a264478ca;
        p.a[1] = 0x2aa8d75fb9302205372890382bb0709fbc2ef7ee5c946503ad9735374e18bab3;
        p.b[0][0] = 0x22bc971e80b3b6615c48061170db79250cb9724accc9753470fd9d67823675e5;
        p.b[0][1] = 0x25a940ee33b2cca5e5ac9d3bd18eedf371f0972501c27590bed28dfd7cf6da7d;
        p.b[1][0] = 0x27fced303a866256295d48c349c2df1dd8a724a333982d98fdb2b75daba4fd69;
        p.b[1][1] = 0x01237a3f6043720ba64d759c995c1a78406d050e26cd73e625f4d4cbca0193a0;
        p.c[0] = 0x0fc49def7d5b0411f6497a63be2ac42f55ef4b21ddde6537b40053b76285302a;
        p.c[1] = 0x044ff0b13c502918f0b2da80bdf5ca685c89fd0197590e2f0a1582c7ea55420e;
        p.signals = new uint256[](21);
        p.signals[0] = 0x000000001f2e3d4c5b6a79880123456789abcdef0123456789abcdef01234567;
        p.signals[1] = 0x0a11ce0000000000000000000000000000000000000000000000000000000003;
        p.signals[2] = 0x000000000000000000000000000000000000000000000000000000006a27e7b8;
        p.signals[3] = 0x0000000000000000000000000000000000000000000000000000000000b0b0b0;
        p.signals[4] = 0x000000000000000000006d6f632e72657473616d74656b6369742e6c69616d65;
        p.signals[5] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[6] = 0x00000000000000000000006d6f632e656c706d6178654072657975622e6e6166;
        p.signals[7] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[8] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[9] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[10] = 0x006f5420656d6954206e69747469755120656854203a6e61797242206863615a;
        p.signals[11] = 0x0000000000000000000000000000000000000000000000000000000000007275;
        p.signals[12] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[13] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[14] = 0x003d32453d2036323032202c3032206e754a2032413d30383d32453d20746153;
        p.signals[15] = 0x000000000000000000000000000000000000004d502030333a372032413d3038;
        p.signals[16] = 0x0000000000000000000000000000000000000000000000000000000000343132;
        p.signals[17] = 0x0000000000000000000000000000000000000000000000000000000000000033;
        p.signals[18] = 0x0000000000000000000000000000000000000000000000000000000000000037;
        p.signals[19] = 0x0000000000000000000000000000000000000000000000000000000000000000;
        p.signals[20] = 0x00000000000000000000000000000000000000000000000000002e5320746150;
    }
}

/// @notice End-to-end proof that `ZkEmailGroth16Verifier` and `PassVouchEscrow` work with a real BN254 Groth16
/// pairing check instead of a stub. The circuits behind the proofs are arity-only stand-ins, so this proves the
/// on-chain half (signal layout, pairing, adapter decoding, escrow flows, tamper resistance), not the zk-email
/// email circuit itself.
contract ZkEmailGroth16RealPairingTest is Test {
    uint256 internal constant T0 = 1_781_000_000;
    uint256 internal constant R = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    uint256 internal constant Q = 21888242871839275222246405745257275088696311157297823662689037894645226208583;
    uint256 internal constant GAS_CAP = 2_000_000;
    uint128 internal constant AMOUNT = 100_000_000;
    bytes32 internal constant REF = bytes32("real-pairing-1");

    string internal constant DOMAIN = "email.ticketmaster.com";
    string internal constant EVENT_NAME = "Zach Bryan: The Quittin Time Tour";
    string internal constant EVENT_DATE = "Sat =E2=80=A2 Jun 20, 2026 =E2=80=A2 7:30 PM";
    string internal constant SELLER_EMAIL = "seller@example.com";
    string internal constant BUYER_EMAIL = "fan.buyer@example.com";
    string internal constant MASKED_RECIPIENT = "f*@example.com";

    enum Kind {
        Listing,
        Seller,
        Buyer
    }

    ListingGroth16Verifier internal listingV;
    SellerGroth16Verifier internal sellerV;
    BuyerGroth16Verifier internal buyerV;
    DKIMRegistry internal registry;
    ZkEmailGroth16Verifier internal adapter;
    PassVouchEscrow internal escrow;
    HookableUSD internal usd;

    address internal owner = makeAddr("owner");
    address internal feeRecipient = makeAddr("feeRecipient");
    address internal seller;
    address internal buyer;

    function setUp() public {
        vm.chainId(84_532);
        vm.warp(T0);

        listingV = new ListingGroth16Verifier();
        sellerV = new SellerGroth16Verifier();
        buyerV = new BuyerGroth16Verifier();
        registry = new DKIMRegistry(owner);
        adapter = new ZkEmailGroth16Verifier(
            owner,
            IDKIMRegistry(address(registry)),
            IGroth16VerifierListing(address(listingV)),
            IGroth16VerifierSeller(address(sellerV)),
            IGroth16VerifierBuyer(address(buyerV))
        );

        Groth16Proof memory listing = RealProofs.listing();
        seller = address(uint160(listing.signals[3]));
        buyer = address(uint160(RealProofs.buyer().signals[3]));
        vm.startPrank(owner);
        registry.setDKIMPublicKeyHash(DOMAIN, bytes32(listing.signals[0]));
        adapter.setDomainProvider(DOMAIN, Provider.Ticketmaster);
        vm.stopPrank();

        usd = new HookableUSD();
        escrow = new PassVouchEscrow(
            IERC20(address(usd)), adapter, feeRecipient, owner, PassVouchEscrow.TimerConfig(7200, 14_400, 900, 1800, 300)
        );
        usd.mint(buyer, 1_000_000_000);
        vm.prank(buyer);
        usd.approve(address(escrow), type(uint256).max);
    }

    /*//////////////////////////////////////////////////////////////
                                HELPERS
    //////////////////////////////////////////////////////////////*/

    function _proof(Kind kind) internal pure returns (Groth16Proof memory) {
        if (kind == Kind.Listing) return RealProofs.listing();
        if (kind == Kind.Seller) return RealProofs.seller();
        return RealProofs.buyer();
    }

    function _proofKind(Kind kind) internal pure returns (ProofKind) {
        if (kind == Kind.Listing) return ProofKind.ListingReceipt;
        if (kind == Kind.Seller) return ProofKind.SellerTransferAccepted;
        return ProofKind.BuyerTransferAccepted;
    }

    function _encode(Groth16Proof memory p) internal pure returns (bytes memory) {
        return abi.encode(p.a, p.b, p.c, p.signals, uint8(0));
    }

    function _clone(Groth16Proof memory p) internal pure returns (Groth16Proof memory q) {
        q.a = [p.a[0], p.a[1]];
        q.b = [[p.b[0][0], p.b[0][1]], [p.b[1][0], p.b[1][1]]];
        q.c = [p.c[0], p.c[1]];
        q.signals = new uint256[](p.signals.length);
        for (uint256 i; i < p.signals.length; ++i) {
            q.signals[i] = p.signals[i];
        }
    }

    function _flipSignal(Groth16Proof memory p, uint256 index, uint256 bit) internal pure returns (Groth16Proof memory q) {
        q = _clone(p);
        q.signals[index] ^= uint256(1) << bit;
    }

    /// @dev Coordinates in calldata order: a0, a1, b00, b01, b10, b11, c0, c1.
    function _coordinate(Groth16Proof memory q, uint256 which) internal pure returns (uint256 value) {
        if (which < 2) return q.a[which];
        if (which < 6) return q.b[(which - 2) / 2][(which - 2) % 2];
        return q.c[which - 6];
    }

    function _setCoordinate(Groth16Proof memory q, uint256 which, uint256 value) internal pure {
        if (which < 2) q.a[which] = value;
        else if (which < 6) q.b[(which - 2) / 2][(which - 2) % 2] = value;
        else q.c[which - 6] = value;
    }

    function _mutateCoordinate(Groth16Proof memory p, uint256 which, uint256 delta, bool xorBit)
        internal
        pure
        returns (Groth16Proof memory q)
    {
        q = _clone(p);
        uint256 value = _coordinate(q, which);
        _setCoordinate(q, which, xorBit ? value ^ delta : value + delta);
    }

    function _f21(uint256[] memory s) internal pure returns (uint256[21] memory out) {
        for (uint256 i; i < 21; ++i) {
            out[i] = s[i];
        }
    }

    function _f22(uint256[] memory s) internal pure returns (uint256[22] memory out) {
        for (uint256 i; i < 22; ++i) {
            out[i] = s[i];
        }
    }

    /// @dev Calls the snarkjs verifier for `kind` directly, bypassing the adapter. A point that is off the curve
    /// makes the precompile fail and burn all gas forwarded to it, so calls are capped to keep the test bounded.
    function _pairing(Kind kind, Groth16Proof memory p) internal view returns (bool) {
        if (kind == Kind.Listing) return listingV.verifyProof{gas: GAS_CAP}(p.a, p.b, p.c, _f21(p.signals));
        if (kind == Kind.Seller) return sellerV.verifyProof{gas: GAS_CAP}(p.a, p.b, p.c, _f22(p.signals));
        return buyerV.verifyProof{gas: GAS_CAP}(p.a, p.b, p.c, _f21(p.signals));
    }

    function _adapterRejects(Kind kind, Groth16Proof memory p) internal {
        bytes memory proof = _encode(p);
        ProofKind expected = _proofKind(kind);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        adapter.verifyEmail{gas: 2 * GAS_CAP}(expected, proof);
    }

    function _seatHash(string memory section, string memory row, string memory seat) internal pure returns (bytes32) {
        (bytes memory date,) = CanonicalTicket.canonDate(bytes(EVENT_DATE));
        return CanonicalTicket.seatHash(
            Provider.Ticketmaster,
            CanonicalTicket.canonEventName(bytes(EVENT_NAME)),
            date,
            CanonicalTicket.canonSeatField(bytes(section), CanonicalTicket.SeatField.Section),
            CanonicalTicket.canonSeatField(bytes(row), CanonicalTicket.SeatField.Row),
            bytes(seat)
        );
    }

    function _eventKeyHash() internal pure returns (bytes32) {
        (bytes memory date,) = CanonicalTicket.canonDate(bytes(EVENT_DATE));
        return CanonicalTicket.eventKeyHash(Provider.Ticketmaster, CanonicalTicket.canonEventName(bytes(EVENT_NAME)), date);
    }

    function _open() internal returns (bytes32 dealId) {
        bytes memory proof = _encode(RealProofs.listing());
        vm.prank(seller);
        dealId = escrow.openDeal(REF, AMOUNT, proof);
    }

    function _openAndFund() internal returns (bytes32 dealId) {
        dealId = _open();
        bytes32 commitment = escrow.buyerEmailCommitmentFor(dealId, CanonicalTicket.emailHash(bytes(BUYER_EMAIL)));
        bytes32 hint = keccak256(CanonicalTicket.canonMaskedHint(bytes(MASKED_RECIPIENT)));
        vm.prank(buyer);
        escrow.fund(dealId, commitment, hint);
    }

    /*//////////////////////////////////////////////////////////////
                  a) REAL ecPairing PASSES AND DRIVES THE ESCROW
    //////////////////////////////////////////////////////////////*/

    function test_ecPairingAcceptsAllThreeRealProofs() public view {
        assertTrue(_pairing(Kind.Listing, RealProofs.listing()));
        assertTrue(_pairing(Kind.Seller, RealProofs.seller()));
        assertTrue(_pairing(Kind.Buyer, RealProofs.buyer()));
    }

    function test_signalCountsMatchAdapterLayout() public view {
        assertEq(RealProofs.listing().signals.length, adapter.LISTING_SIGNALS());
        assertEq(RealProofs.seller().signals.length, adapter.SELLER_SIGNALS());
        assertEq(RealProofs.buyer().signals.length, adapter.BUYER_SIGNALS());
    }

    function test_adapterDecodesRealProofsIntoClaims() public view {
        EmailClaim memory l = adapter.verifyEmail(ProofKind.ListingReceipt, _encode(RealProofs.listing()));
        assertEq(uint8(l.provider), uint8(Provider.Ticketmaster));
        assertEq(l.subject, seller);
        assertEq(l.emailTimestamp, T0 - 3600);
        assertEq(l.emailNullifier, bytes32(RealProofs.listing().signals[1]));
        assertEq(l.eventKeyHash, _eventKeyHash());
        assertEq(l.toEmailHash, CanonicalTicket.emailHash(bytes(SELLER_EMAIL)));
        assertEq(l.seatHashes.length, 1);
        assertEq(l.seatHashes[0], _seatHash("112", "14", "7"));
        assertEq(l.nameHintHash, CanonicalTicket.nameHintHash(bytes("Pat")));

        EmailClaim memory s = adapter.verifyEmail(ProofKind.SellerTransferAccepted, _encode(RealProofs.seller()));
        assertEq(s.subject, seller);
        assertEq(s.eventKeyHash, _eventKeyHash());
        assertEq(s.recipientHintHash, keccak256(CanonicalTicket.canonMaskedHint(bytes(MASKED_RECIPIENT))));
        assertEq(s.seatHashes.length, 0);

        EmailClaim memory b = adapter.verifyEmail(ProofKind.BuyerTransferAccepted, _encode(RealProofs.buyer()));
        assertEq(b.subject, buyer);
        assertEq(b.toEmailHash, CanonicalTicket.emailHash(bytes(BUYER_EMAIL)));
        assertEq(b.seatHashes.length, 1);
        assertEq(b.seatHashes[0], _seatHash("214", "3", "7"));
        assertEq(b.nameHintHash, CanonicalTicket.nameHintHash(bytes("Pat S.")));
    }

    function test_openDealPassesRealPairing() public {
        bytes32 dealId = _open();
        PassVouchEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(uint8(d.state), uint8(PassVouchEscrow.DealState.Open));
        assertEq(d.seller, seller);
        assertEq(d.seatHash, _seatHash("112", "14", "7"));
        assertEq(d.eventKeyHash, _eventKeyHash());
    }

    function test_claimWithProofPassesRealPairingAndPaysSeller() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 600);
        bytes memory proof = _encode(RealProofs.seller());
        vm.prank(seller);
        escrow.claimWithProof(dealId, proof);
        assertEq(uint8(escrow.getDeal(dealId).state), uint8(PassVouchEscrow.DealState.ClaimPending));
        assertTrue(escrow.acceptNullifierUsed(escrow.acceptNullifierFor(bytes32(RealProofs.seller().signals[1]))));

        vm.warp(T0 + 600 + 900);
        escrow.finalizeClaim(dealId);
        PassVouchEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(uint8(d.state), uint8(PassVouchEscrow.DealState.Released));
        assertEq(usd.balanceOf(seller), AMOUNT - d.fee);
        assertEq(usd.balanceOf(feeRecipient), d.fee);
    }

    function test_disputeWithProofPassesRealPairingAndRefundsBuyer() public {
        bytes32 dealId = _openAndFund();
        assertEq(usd.balanceOf(buyer), 1_000_000_000 - AMOUNT);
        vm.warp(T0 + 600);
        bytes memory proof = _encode(RealProofs.buyer());
        vm.prank(buyer);
        escrow.disputeWithProof(dealId, proof);
        PassVouchEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(uint8(d.state), uint8(PassVouchEscrow.DealState.Refunded));
        assertEq(uint8(d.reason), uint8(PassVouchEscrow.ResolutionReason.SeatMismatchProven));
        assertEq(usd.balanceOf(buyer), 1_000_000_000);
        assertTrue(escrow.listingBurned(d.listingNullifier));
    }

    function test_realProofIsBoundToItsSubject() public {
        bytes memory proof = _encode(RealProofs.listing());
        vm.prank(buyer);
        vm.expectRevert(PassVouchEscrow.ProofSubjectMismatch.selector);
        escrow.openDeal(REF, AMOUNT, proof);
    }

    function test_realProofIsBoundToItsKind() public {
        assertFalse(_pairing(Kind.Buyer, RealProofs.listing()));
        _adapterRejects(Kind.Buyer, RealProofs.listing());
        Groth16Proof memory listing = RealProofs.listing();
        bytes memory proof = _encode(listing);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        adapter.verifyEmail(ProofKind.SellerTransferAccepted, proof);
    }

    function test_realProofsRejectedWhenKeyRevoked() public {
        bytes32 key = bytes32(RealProofs.listing().signals[0]);
        vm.prank(owner);
        registry.revokeDKIMPublicKeyHash(key);
        bytes memory proof = _encode(RealProofs.listing());
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.DkimKeyNotRegistered.selector, DOMAIN, key));
        escrow.openDeal(REF, AMOUNT, proof);
    }

    /*//////////////////////////////////////////////////////////////
                      b) ANY MUTATION FAILS ecPairing
    //////////////////////////////////////////////////////////////*/

    function _kindSignals(Kind kind) internal pure returns (uint256) {
        return kind == Kind.Seller ? 22 : 21;
    }

    function test_everySingleBitSignalMutationFailsPairingAndAdapter() public {
        for (uint256 k; k < 3; ++k) {
            Kind kind = Kind(k);
            Groth16Proof memory p = _proof(kind);
            for (uint256 i; i < _kindSignals(kind); ++i) {
                Groth16Proof memory bad = _flipSignal(p, i, 0);
                assertFalse(_pairing(kind, bad), "pairing accepted mutated signal");
                _adapterRejects(kind, bad);
            }
        }
    }

    function test_namedFieldMutationsRevertInvalidProofInOpenDeal() public {
        uint256[8] memory fields = [uint256(0), 1, 2, 3, 10, 14, 16, 18];
        string[8] memory names = ["dkimKeyHash", "nullifier", "timestamp", "subject", "event", "date", "section", "seat"];
        Groth16Proof memory p = RealProofs.listing();
        for (uint256 n; n < fields.length; ++n) {
            bytes memory proof = _encode(_flipSignal(p, fields[n], 0));
            vm.prank(seller);
            vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
            escrow.openDeal(REF, AMOUNT, proof);
            assertEq(uint8(escrow.getDeal(escrow.computeDealId(seller, REF)).state), 0, names[n]);
        }
    }

    function test_mutatedSignalsRevertInvalidProofInClaimAndDispute() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 600);

        Groth16Proof memory sellerProof = RealProofs.seller();
        for (uint256 i; i < sellerProof.signals.length; ++i) {
            bytes memory proof = _encode(_flipSignal(sellerProof, i, 0));
            vm.prank(seller);
            vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
            escrow.claimWithProof(dealId, proof);
        }

        Groth16Proof memory buyerProof = RealProofs.buyer();
        for (uint256 i; i < buyerProof.signals.length; ++i) {
            bytes memory proof = _encode(_flipSignal(buyerProof, i, 0));
            vm.prank(buyer);
            vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
            escrow.disputeWithProof(dealId, proof);
        }
        assertEq(uint8(escrow.getDeal(dealId).state), uint8(PassVouchEscrow.DealState.Funded));
    }

    function test_everyProofCoordinateMutationFailsPairingAndAdapter() public {
        for (uint256 k; k < 3; ++k) {
            Kind kind = Kind(k);
            Groth16Proof memory p = _proof(kind);
            for (uint256 which; which < 8; ++which) {
                Groth16Proof memory flipped = _mutateCoordinate(p, which, 1, true);
                assertFalse(_pairing(kind, flipped), "pairing accepted flipped coordinate");
                _adapterRejects(kind, flipped);

                Groth16Proof memory aliased = _mutateCoordinate(p, which, Q, false);
                assertFalse(_pairing(kind, aliased), "pairing accepted coordinate + q");
                _adapterRejects(kind, aliased);
            }
        }
    }

    function test_negatedProofPointFailsPairing() public view {
        Groth16Proof memory p = _clone(RealProofs.listing());
        p.a[1] = Q - p.a[1];
        assertFalse(_pairing(Kind.Listing, p));
    }

    /// @dev `s + r` is the same field element, so a verifier without the `< r` check would accept it.
    function test_signalPlusScalarFieldModulusIsRejected() public view {
        for (uint256 k; k < 3; ++k) {
            Kind kind = Kind(k);
            Groth16Proof memory p = _clone(_proof(kind));
            for (uint256 i; i < _kindSignals(kind); ++i) {
                uint256 original = p.signals[i];
                p.signals[i] = original + R;
                assertFalse(_pairing(kind, p), "accepted signal + r");
                p.signals[i] = original;
            }
        }
    }

    function test_zeroProofIsRejected() public {
        Groth16Proof memory p = _clone(RealProofs.listing());
        p.a = [uint256(0), 0];
        p.b = [[uint256(0), 0], [uint256(0), 0]];
        p.c = [uint256(0), 0];
        assertFalse(_pairing(Kind.Listing, p));
        _adapterRejects(Kind.Listing, p);
    }

    function testFuzz_anySingleBitFlipFailsPairing(uint8 kindSeed, uint8 index, uint8 bit) public view {
        Kind kind = Kind(bound(kindSeed, 0, 2));
        uint256 i = bound(index, 0, _kindSignals(kind) - 1);
        assertFalse(_pairing(kind, _flipSignal(_proof(kind), i, bit)));
    }

    function testFuzz_anyCoordinateBitFlipFailsPairing(uint8 kindSeed, uint8 which, uint8 bit) public view {
        Kind kind = Kind(bound(kindSeed, 0, 2));
        uint256 w = bound(which, 0, 7);
        assertFalse(_pairing(kind, _mutateCoordinate(_proof(kind), w, uint256(1) << bit, true)));
    }

    /*//////////////////////////////////////////////////////////////
                           c) ONCHAIN GAS COST
    //////////////////////////////////////////////////////////////*/

    function test_gasPairingVerification() public {
        Groth16Proof memory listing = RealProofs.listing();
        Groth16Proof memory sellerProof = RealProofs.seller();
        Groth16Proof memory buyerProof = RealProofs.buyer();

        uint256 g = gasleft();
        assertTrue(listingV.verifyProof(listing.a, listing.b, listing.c, _f21(listing.signals)));
        uint256 listingGas = g - gasleft();

        g = gasleft();
        assertTrue(sellerV.verifyProof(sellerProof.a, sellerProof.b, sellerProof.c, _f22(sellerProof.signals)));
        uint256 sellerGas = g - gasleft();

        g = gasleft();
        assertTrue(buyerV.verifyProof(buyerProof.a, buyerProof.b, buyerProof.c, _f21(buyerProof.signals)));
        uint256 buyerGas = g - gasleft();

        bytes memory encoded = _encode(listing);
        g = gasleft();
        adapter.verifyEmail(ProofKind.ListingReceipt, encoded);
        uint256 adapterGas = g - gasleft();

        emit log_named_uint("gas: Groth16 pairing verifyProof, listing (21 signals)", listingGas);
        emit log_named_uint("gas: Groth16 pairing verifyProof, seller (22 signals)", sellerGas);
        emit log_named_uint("gas: Groth16 pairing verifyProof, buyer (21 signals)", buyerGas);
        emit log_named_uint("gas: adapter.verifyEmail listing (pairing + decode + registry)", adapterGas);
        assertLt(listingGas, 400_000);
        assertLt(sellerGas, 400_000);
        assertLt(buyerGas, 400_000);
    }

    function test_gasOpenDeal() public {
        bytes memory proof = _encode(RealProofs.listing());
        vm.prank(seller);
        uint256 g = gasleft();
        escrow.openDeal(REF, AMOUNT, proof);
        uint256 used = g - gasleft();
        emit log_named_uint("gas: escrow.openDeal with real pairing", used);
        assertLt(used, 900_000);
    }

    function test_gasClaimWithProof() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 600);
        bytes memory proof = _encode(RealProofs.seller());
        vm.prank(seller);
        uint256 g = gasleft();
        escrow.claimWithProof(dealId, proof);
        uint256 used = g - gasleft();
        emit log_named_uint("gas: escrow.claimWithProof with real pairing", used);
        assertLt(used, 900_000);
    }

    function test_gasDisputeWithProof() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 600);
        bytes memory proof = _encode(RealProofs.buyer());
        vm.prank(buyer);
        uint256 g = gasleft();
        escrow.disputeWithProof(dealId, proof);
        uint256 used = g - gasleft();
        emit log_named_uint("gas: escrow.disputeWithProof with real pairing", used);
        assertLt(used, 900_000);
    }
}
