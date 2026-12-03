class ImageLoader {
    constructor() {
        this.images = {};
    }

    load() {
        let root = "./img";
        // gamemaker '데이지 퍼즐' 묶음의 시트 두 장. build.sh 가 이 두 줄을 data URI 로 바꿔 넣는다.
        //   tiles: 꽃잎·꽃 한가운데·단추·이펙트 (8열 7행, 한 칸 64픽셀)
        //   scene: 들판 배경 두 장 (왼쪽 절반 낮, 오른쪽 절반 해 질 녘)
        this.images.tiles = LoadImage(root + "/daisy_tiles.png");
        this.images.scene = LoadImage(root + "/daisy_scene.png");
        console.log("[ImageLoader] load images!");
    }
}
